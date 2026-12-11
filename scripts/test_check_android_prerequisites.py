import tempfile
import unittest
from pathlib import Path

from check_android_prerequisites import check


class AndroidPrerequisitesTests(unittest.TestCase):
    def test_complete_setup(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            jar = root / "sdk/platforms/android-37/android.jar"
            jar.parent.mkdir(parents=True)
            jar.touch()
            ndk = root / "ndk"
            (ndk / "toolchains/llvm/prebuilt").mkdir(parents=True)
            (ndk / "source.properties").touch()
            env = {"ANDROID_HOME": str(root / "sdk"), "NDK_HOME": str(ndk)}
            def run(args):
                return "javac 17.0.12" if args[-1] == "-version" else "aarch64-linux-android\nx86_64-unknown-linux-gnu"
            self.assertEqual([ok for ok, _, _ in check("    compileSdk = 37", env, run)], [True] * 4)

    def test_ci_sdk_layout(self):
        with tempfile.TemporaryDirectory() as tmp:
            platforms = Path(tmp) / "platforms"
            jar = platforms / "android-37.0/android.jar"
            jar.parent.mkdir(parents=True)
            env = {"ANDROID_HOME": tmp}

            self.assertFalse(check("compileSdk = 37", env, lambda args: "")[1][0])
            jar.touch()
            self.assertTrue(check("compileSdk = 37", env, lambda args: "")[1][0])
            self.assertFalse(check("compileSdk = 38", env, lambda args: "")[1][0])

    def test_missing_platform_suggests_package_used_in_ci(self):
        results = check("compileSdk = 37", {}, lambda args: "")
        self.assertIn('sdkmanager --install "platforms;android-37.0"', results[1][2])

    def test_missing_setup(self):
        results = check("compileSdk = 37", {}, lambda args: "")
        self.assertEqual([ok for ok, _, _ in results], [False] * 4)
        self.assertTrue(all(fix for _, _, fix in results))

    def test_old_java_and_missing_exact_target(self):
        def run(args):
            return "javac 11.0.1" if args[-1] == "-version" else "aarch64-linux-android-extra"
        results = check("compileSdk = 37", {}, run)
        self.assertFalse(results[0][0])
        self.assertFalse(results[3][0])

    def test_dynamic_sdk_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            jar = Path(tmp) / "platforms/android-38/android.jar"
            jar.parent.mkdir(parents=True)
            jar.touch()
            env = {"ANDROID_SDK_ROOT": tmp}
            self.assertTrue(check("compileSdk = 38 // comment", env, lambda args: "")[1][0])
            self.assertFalse(check("compileSdk = 37", env, lambda args: "")[1][0])
            self.assertFalse(check("compileSdk = version", env, lambda args: "")[1][0])


if __name__ == "__main__":
    unittest.main()
