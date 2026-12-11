use std::sync::{
    Mutex,
    mpsc::{self, Receiver, Sender},
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, Url};
use tiny_http::{Header, Method, Request, Response, Server};
use uuid::Uuid;

use crate::{LOGIN_URL, bundled_page, chrome_auth};

pub(crate) const CANCEL_PATH: &str = "cancel-browser-sign-in";
pub(crate) const REOPEN_PATH: &str = "reopen-browser-sign-in";
const TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Default)]
pub(crate) struct DesktopSignIn(Mutex<Option<Sender<BrowserAction>>>);

enum BrowserAction {
    Cancel,
    Reopen,
}

impl DesktopSignIn {
    pub(crate) fn cancel(&self) -> bool {
        self.send(BrowserAction::Cancel)
    }

    pub(crate) fn reopen(&self) {
        self.send(BrowserAction::Reopen);
    }

    fn send(&self, action: BrowserAction) -> bool {
        self.0
            .lock()
            .expect("desktop sign-in state")
            .as_ref()
            .is_some_and(|pending| pending.send(action).is_ok())
    }
}

enum Outcome {
    Complete(Url),
    Cancelled,
    Failed,
}

pub(crate) fn start(app: AppHandle, challenge: String) {
    let state = app.state::<DesktopSignIn>();
    let (cancel, cancelled) = mpsc::channel();
    {
        let mut pending = state.0.lock().expect("desktop sign-in state");
        if pending.is_some() {
            return;
        }
        *pending = Some(cancel);
    }

    tauri::async_runtime::spawn_blocking(move || {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let outcome = if window
            .navigate(bundled_page("desktop-sign-in.html"))
            .is_ok()
        {
            open_and_wait(&challenge, &cancelled)
        } else {
            Outcome::Failed
        };
        let destination = match outcome {
            Outcome::Complete(callback) => callback,
            Outcome::Cancelled => Url::parse(LOGIN_URL).expect("Omnix login URL"),
            Outcome::Failed => bundled_page("desktop-sign-in-error.html"),
        };
        *app.state::<DesktopSignIn>()
            .0
            .lock()
            .expect("desktop sign-in state") = None;
        if window.navigate(destination).is_err() {
            eprintln!("Could not return to Omnix after browser sign-in");
        }
        let _ = window.unminimize();
        let _ = window.set_focus();
    });
}

fn open_and_wait(challenge: &str, actions: &Receiver<BrowserAction>) -> Outcome {
    let Ok(server) = Server::http(("127.0.0.1", 0)) else {
        return Outcome::Failed;
    };
    let address = server.server_addr();
    let Some(address) = address.to_ip() else {
        return Outcome::Failed;
    };
    let endpoint = format!("http://{address}/omnix/oauth/{}", Uuid::new_v4());
    let redirect = Url::parse(&endpoint).expect("Omnix loopback callback");
    let request = chrome_auth::browser_request(challenge, &endpoint);
    if !open_browser(request.as_str()) {
        return Outcome::Failed;
    }
    wait_for_callback(&server, &redirect, actions, TIMEOUT, || {
        open_browser(request.as_str());
    })
}

fn open_browser(url: &str) -> bool {
    open::that(url).is_ok()
}

fn wait_for_callback(
    server: &Server,
    redirect: &Url,
    actions: &Receiver<BrowserAction>,
    timeout: Duration,
    reopen: impl Fn(),
) -> Outcome {
    let deadline = Instant::now() + timeout;
    let address = redirect.authority();
    while Instant::now() < deadline {
        match actions.try_recv() {
            Ok(BrowserAction::Cancel) => return Outcome::Cancelled,
            Ok(BrowserAction::Reopen) => reopen(),
            Err(_) => {}
        }
        let request = match server.recv_timeout(Duration::from_millis(150)) {
            Ok(Some(request)) => request,
            Ok(None) => continue,
            Err(_) => return Outcome::Failed,
        };
        let path = request.url().split('?').next();
        let valid_host = request
            .headers()
            .iter()
            .any(|header| header.field.equiv("Host") && header.value.as_str() == address);
        if request.method() != &Method::Get || !valid_host || path != Some(redirect.path()) {
            reply(request, 404, "This Omnix sign-in link is unavailable.");
            continue;
        }

        let callback = format!("http://{address}{}", request.url());
        let Some(callback) = chrome_auth::web_callback(&callback, redirect.as_str()) else {
            if Url::parse(&callback)
                .is_ok_and(|url| url.query_pairs().any(|(key, _)| key == "error"))
            {
                reply(
                    request,
                    400,
                    "Google sign-in stopped. Return to Omnix to try again.",
                );
                return Outcome::Failed;
            }
            reply(request, 400, "This Omnix sign-in link is invalid.");
            continue;
        };
        reply(
            request,
            200,
            "Return to the Omnix desktop app to finish signing in.",
        );
        return Outcome::Complete(callback);
    }
    Outcome::Failed
}

fn reply(request: Request, status: u16, message: &'static str) {
    let mut response = Response::from_string(message).with_status_code(status);
    for (name, value) in [
        ("Cache-Control", "no-store"),
        ("Referrer-Policy", "no-referrer"),
        ("Content-Type", "text/plain; charset=utf-8"),
    ] {
        response.add_header(Header::from_bytes(name, value).expect("static response header"));
    }
    let _ = request.respond(response);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::{SocketAddr, TcpStream},
        thread,
    };

    fn get(address: SocketAddr, host: &str, target: &str) -> String {
        let mut socket = TcpStream::connect(address).unwrap();
        socket
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        write!(
            socket,
            "GET {target} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n"
        )
        .unwrap();
        let mut response = String::new();
        socket.read_to_string(&mut response).unwrap();
        response
    }

    #[test]
    fn loopback_routes_only_one_code_for_the_current_attempt() {
        let server = Server::http(("127.0.0.1", 0)).unwrap();
        let address = server.server_addr().to_ip().unwrap();
        let path = "/omnix/oauth/current-attempt";
        let redirect = Url::parse(&format!("http://{address}{path}")).unwrap();
        let (actions, received) = mpsc::channel();
        let (reopened, browser) = mpsc::channel();
        let listener = thread::spawn(move || {
            wait_for_callback(&server, &redirect, &received, Duration::from_secs(3), || {
                reopened.send(()).unwrap();
            })
        });
        actions.send(BrowserAction::Reopen).unwrap();
        browser.recv_timeout(Duration::from_secs(2)).unwrap();
        assert!(get(address, "example.com", path).starts_with("HTTP/1.1 404"));
        assert!(
            get(address, &address.to_string(), "/omnix/oauth/old-attempt")
                .starts_with("HTTP/1.1 404")
        );
        assert!(
            get(
                address,
                &address.to_string(),
                &format!("{path}?code=one&code=two")
            )
            .starts_with("HTTP/1.1 400")
        );
        assert!(
            get(address, &address.to_string(), &format!("{path}?code=one"))
                .starts_with("HTTP/1.1 200")
        );
        let Outcome::Complete(url) = listener.join().unwrap() else {
            panic!("expected the current authorization code");
        };
        assert_eq!(
            url.as_str(),
            "https://www.omni-x.co.in/auth/callback?code=one&next=%2Fchat"
        );
    }

    #[test]
    fn cancelling_closes_the_callback_wait() {
        let server = Server::http(("127.0.0.1", 0)).unwrap();
        let redirect = Url::parse("http://127.0.0.1/omnix/oauth/attempt").unwrap();
        let (cancel, cancelled) = mpsc::channel();
        cancel.send(BrowserAction::Cancel).unwrap();
        assert!(matches!(
            wait_for_callback(&server, &redirect, &cancelled, Duration::from_secs(1), || {}),
            Outcome::Cancelled
        ));
    }
}
