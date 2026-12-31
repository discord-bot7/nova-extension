#!/usr/bin/env python3
"""Nova native messaging updater for unpacked Chrome extensions on macOS/Linux."""
import argparse
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import struct
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

HOST = "com.nova_extension.updater"
REPO = "discord-bot7/nova-extension"
REQUIRED = {"manifest.json", "background.js", "content.js", "sidepanel.html",
            "sidepanel.css", "sidepanel.js", "storage.js"}
ROOT_FILE = re.compile(r"[A-Za-z0-9_-]+\.(?:js|css|html)\Z")
ICON_FILE = re.compile(r"icons/[A-Za-z0-9_-]+\.png\Z")
SHA = re.compile(r"[0-9a-f]{40}\Z")
ID = re.compile(r"[a-p]{32}\Z")
LIMIT = 8 * 1024 * 1024
TOTAL_LIMIT = 32 * 1024 * 1024
PERMISSIONS = ("permissions", "optional_permissions", "host_permissions",
               "optional_host_permissions", "content_scripts", "externally_connectable")


def managed(name):
    return name == "manifest.json" or bool(ROOT_FILE.fullmatch(name) or ICON_FILE.fullmatch(name))


def safe_path(root, name):
    if not managed(name):
        raise ValueError("مسار غير مسموح")
    path = root / name
    for part in (path, *path.parents):
        if part == root:
            break
        if part.is_symlink():
            raise ValueError("روابط الملفات غير مسموحة")
    if not path.resolve().is_relative_to(root):
        raise ValueError("مسار خارج مجلد الإضافة")
    return path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git_blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def snapshot(root):
    result = {}
    for path in list(root.iterdir()) + list((root / "icons").glob("*.png")):
        name = path.relative_to(root).as_posix()
        if managed(name):
            path = safe_path(root, name)
            if path.is_file():
                result[name] = digest(path.read_bytes())
    return result


def atomic_write(path, data, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".nova-", dir=str(path.parent))
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def save_json(path, data):
    atomic_write(path, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())


class RestrictedRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        u = urllib.parse.urlsplit(newurl)
        if u.scheme != "https" or u.hostname not in ("api.github.com", "raw.githubusercontent.com"):
            raise ValueError("وجهة إعادة توجيه غير مسموحة")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, limit=LIMIT):
    opener = urllib.request.build_opener(RestrictedRedirect())
    req = urllib.request.Request(url, headers={"User-Agent": "Nova-Updater",
                                                "Accept": "application/vnd.github+json",
                                                "Cache-Control": "no-cache"})
    with opener.open(req, timeout=25) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("حجم الملف أكبر من المسموح")
    return data


def remote_tree():
    base = "https://api.github.com/repos/" + REPO
    commit = json.loads(fetch(base + "/commits/main?nova=" + str(time.time_ns()), 2 * 1024 * 1024))
    sha = commit.get("sha", "")
    if not SHA.fullmatch(sha):
        raise ValueError("معرّف إصدار غير صالح")
    tree_sha = commit.get("commit", {}).get("tree", {}).get("sha", "")
    if not SHA.fullmatch(tree_sha):
        raise ValueError("معرّف شجرة الملفات غير صالح")
    tree = json.loads(fetch(base + "/git/trees/" + tree_sha + "?recursive=1", 4 * 1024 * 1024))
    if tree.get("truncated"):
        raise ValueError("قائمة الملفات غير مكتملة")
    files = {}
    for item in tree.get("tree", []):
        name = item.get("path", "")
        if managed(name):
            if item.get("type") != "blob" or item.get("mode") not in ("100644", "100755") or not SHA.fullmatch(item.get("sha", "")):
                raise ValueError("ملف غير صالح في المستودع")
            files[name] = item["sha"]
    if not REQUIRED.issubset(files):
        raise ValueError("نسخة المستودع تفتقد ملفات أساسية")
    return sha, files


def remote_file(sha, name, blob):
    url = "https://raw.githubusercontent.com/" + REPO + "/" + sha + "/" + name
    data = fetch(url)
    if git_blob(data) != blob:
        raise ValueError("تعذر التحقق من سلامة الملف")
    return data


def permission_changes(old, new):
    return [key for key in PERMISSIONS if old.get(key) != new.get(key)]


def inspect_remote(root):
    sha, files = remote_tree()
    manifest = json.loads(remote_file(sha, "manifest.json", files["manifest.json"]))
    if manifest.get("manifest_version") != 3 or manifest.get("name") != "Nova":
        raise ValueError("ملف تعريف الإضافة غير صالح")
    old = json.loads(safe_path(root, "manifest.json").read_text())
    changed = []
    for name, blob in files.items():
        path = safe_path(root, name)
        if not path.is_file() or git_blob(path.read_bytes()) != blob:
            changed.append(name)
    return sha, files, manifest, old, changed


def install_update(config, state_path, request):
    root = Path(config["root"]).resolve()
    if request.get("op") not in ("check", "update"):
        raise ValueError("طلب غير معروف")
    sha, files, manifest, old, changed = inspect_remote(root)
    changes = permission_changes(old, manifest)
    if request["op"] == "check":
        return {"ok": True, "available": bool(changed), "sha": sha,
                "version": manifest.get("version"), "permissionChanges": changes}
    if request.get("sha") != sha:
        raise ValueError("تغير الإصدار على GitHub، اضغط تحديث مجددًا")
    if changes and request.get("allowPermissionChanges") is not True:
        raise ValueError("تحتاج تغييرات الصلاحيات إلى موافقتك")
    baseline = config.get("baseline", {})
    for name in changed:
        path = safe_path(root, name)
        current = digest(path.read_bytes()) if path.is_file() else None
        if current != baseline.get(name):
            raise ValueError("توجد تعديلات محلية في " + name + "، احفظها أولاً")
    payload = {}
    for name in changed:
        payload[name] = remote_file(sha, name, files[name])
        if sum(map(len, payload.values())) > TOTAL_LIMIT:
            raise ValueError("حجم التحديث أكبر من المسموح")
    # Check again after downloading, before touching any installed files.
    backups = {}
    for name in changed:
        path = safe_path(root, name)
        previous = path.read_bytes() if path.is_file() else None
        if (digest(previous) if previous is not None else None) != baseline.get(name):
            raise ValueError("تغير ملف محلي أثناء التحديث: " + name)
        backups[name] = previous
    written = []
    try:
        # Write the manifest last.
        for name in sorted(changed, key=lambda n: n == "manifest.json"):
            atomic_write(safe_path(root, name), payload[name], 0o644)
            written.append(name)
        for name, data in payload.items():
            config["baseline"][name] = digest(data)
        save_json(state_path, config)
    except Exception:
        for name in reversed(written):
            path = safe_path(root, name)
            if backups[name] is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path, backups[name], 0o644)
        raise
    return {"ok": True, "updated": bool(changed), "version": manifest.get("version")}


def browser_paths(browser):
    if sys.platform == "darwin":
        names = {"chrome": "Google/Chrome", "edge": "Microsoft Edge",
                 "brave": "BraveSoftware/Brave-Browser", "chromium": "Chromium"}
        return Path.home() / "Library/Application Support" / names[browser] / "NativeMessagingHosts"
    if sys.platform.startswith("linux"):
        names = {"chrome": "google-chrome", "edge": "microsoft-edge",
                 "brave": "BraveSoftware/Brave-Browser", "chromium": "chromium"}
        return Path.home() / ".config" / names[browser] / "NativeMessagingHosts"
    raise ValueError("التثبيت التلقائي متاح على macOS وLinux")


def path_id(root):
    h = hashlib.sha256(os.fsencode(str(root))).hexdigest()[:32]
    return "".join(chr(ord("a") + int(c, 16)) for c in h)


def install(browser, extension_id):
    root = Path(__file__).resolve().parent
    if not (root / "manifest.json").is_file():
        raise ValueError("شغّل المثبّت من مجلد الإضافة")
    extension_id = extension_id or path_id(root)
    if not ID.fullmatch(extension_id):
        raise ValueError("معرّف الإضافة غير صالح")
    host_dir = Path.home() / ".local/share/nova-updater" / extension_id
    host_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(host_dir, 0o700)
    state = host_dir / "state.json"
    if state.exists():
        previous = json.loads(state.read_text())
        if previous.get("root") != str(root):
            raise ValueError("هذا المعرّف مسجل لمجلد آخر")
    else:
        save_json(state, {"root": str(root), "baseline": snapshot(root)})
    atomic_write(host_dir / "host.py", Path(__file__).read_bytes())
    launcher = "#!/bin/sh\nexec " + shlex.quote(sys.executable) + " " + shlex.quote(str(host_dir / "host.py")) + ' "$@"\n'
    atomic_write(host_dir / "launch", launcher.encode(), 0o700)
    manifest = {"name": HOST, "description": "Nova extension updater", "path": str(host_dir / "launch"),
                "type": "stdio", "allowed_origins": ["chrome-extension://" + extension_id + "/"]}
    save_json(browser_paths(browser) / (HOST + ".json"), manifest)
    print("تم تثبيت مساعد Nova. معرّف الإضافة:", extension_id)
    print("أعد فتح لوحة Nova واضغط زر التحديث.")


def native_main():
    state = Path(__file__).resolve().parent / "state.json"
    try:
        raw = sys.stdin.buffer.read(4)
        if len(raw) != 4:
            return
        size = struct.unpack("<I", raw)[0]
        if size > 4096:
            raise ValueError("الطلب أكبر من المسموح")
        request = json.loads(sys.stdin.buffer.read(size))
        if not isinstance(request, dict):
            raise ValueError("طلب غير صالح")
        with open(str(state) + ".lock", "a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            config = json.loads(state.read_text())
            response = install_update(config, state, request)
    except Exception as error:
        response = {"ok": False, "error": str(error)}
    encoded = json.dumps(response, ensure_ascii=False).encode()
    sys.stdout.buffer.write(struct.pack("<I", len(encoded)) + encoded)
    sys.stdout.buffer.flush()


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "install":
        parser = argparse.ArgumentParser()
        parser.add_argument("command", choices=["install"])
        parser.add_argument("--browser", choices=["chrome", "edge", "brave", "chromium"], default="chrome")
        parser.add_argument("--extension-id")
        args = parser.parse_args()
        try:
            install(args.browser, args.extension_id)
        except Exception as exc:
            sys.exit(str(exc))
    else:
        native_main()
