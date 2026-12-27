"""Ví dụ Python: tạo hồ sơ, mở, điều khiển bằng Playwright, đóng lại.
Cài: pip install playwright   (không cần "playwright install", vì dùng trình duyệt của app)
Chạy (PowerShell): $env:ANTIDETECT_TOKEN = "token trong Cài đặt"; python antidetect.py"""
import json, os, urllib.error, urllib.parse, urllib.request

class Antidetect:
    def __init__(self, token, base="http://127.0.0.1:35111/v1"):
        self.token, self.base = token, base
        self.http = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # luôn gọi thẳng vào máy này

    def call(self, method, path, body=None, **query):
        url = self.base + path + ("?" + urllib.parse.urlencode(query) if query else "")
        req = urllib.request.Request(url, method=method, data=None if body is None else json.dumps(body).encode(),
                                     headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"})
        try:
            with self.http.open(req, timeout=180) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{e.code}: {json.load(e)['error']}") from None

if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    app = Antidetect(os.environ["ANTIDETECT_TOKEN"], os.environ.get("ANTIDETECT_API", "http://127.0.0.1:35111/v1"))

    # Có proxy thì thêm vào rồi gắn cho hồ sơ:
    # px = app.call("POST", "/proxies", {"text": "host:port:user:pass", "kind": "http"})["ids"][0]
    profile = app.call("POST", "/profiles", {"name": "Thử Python", "folder": "Thử"})[0]
    run = app.call("POST", f"/profiles/{profile['id']}/start")
    print("Cảnh báo:", run["warnings"])
    try:
        with sync_playwright() as p:
            browser = p.chromium.connect_over_cdp(run["wsEndpoint"])
            page = browser.contexts[0].new_page()  # dùng context có sẵn, đừng tạo context mới: nó không có cookie của hồ sơ
            page.goto(os.environ.get("ANTIDETECT_URL", "https://example.com"))
            print("Tiêu đề:", page.title())
    finally:
        app.call("POST", f"/profiles/{profile['id']}/stop")
    print("Số cookie:", len(app.call("GET", f"/profiles/{profile['id']}/cookies")))
    app.call("DELETE", f"/profiles/{profile['id']}")  # vào thùng rác, còn khôi phục được
