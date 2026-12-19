from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
import threading
import unittest
import urllib.parse

from client import ContentApiError, PerqzContentClient, build_collection_query

FIXTURE_PATH = os.path.join(os.path.dirname(__file__), "..", "fixtures", "delivery-responses.json")
with open(FIXTURE_PATH, "r", encoding="utf-8") as f:
    FIXTURE = json.load(f)

MULTI_PAGE_PATH = os.path.join(os.path.dirname(__file__), "..", "fixtures", "multi-page.json")
with open(MULTI_PAGE_PATH, "r", encoding="utf-8") as f:
    MULTI_PAGE = json.load(f)


class ContentClientTest(unittest.TestCase):
    def test_client_parses_fixtures_and_errors(self) -> None:
        seen = []

        def fake_fetch(url: str, headers: dict):
            seen.append((url, headers))
            if "/collections/missing" in url:
                return 404, json.dumps(FIXTURE["errorResponse"])
            if "/collections/articles" in url:
                return 200, json.dumps(FIXTURE["collectionResponse"])
            if "/collections" in url:
                return 200, json.dumps(FIXTURE["collectionsListResponse"])
            if "/media/" in url:
                return 200, json.dumps(FIXTURE["mediaResponse"])
            return 200, "{}"

        client = PerqzContentClient("pzc_test_key", fetch_impl=fake_fetch)
        qs = build_collection_query(
            locale="ta",
            populate="*",
            fields=["title", "price"],
            sort="price:desc",
            page=1,
            page_size=25,
            filters={"price": {"$gte": 100}},
        )
        self.assertIn("locale=ta", qs)
        self.assertIn("sort=price%3Adesc", qs)

        lst = client.list_collections()
        self.assertEqual(lst["collections"][0]["slug"], "articles")

        col = client.get_collection("articles", locale="ta", populate="*", page=1, page_size=25)
        self.assertEqual(col["locale"], "ta")
        self.assertEqual(col["entries"][0]["slug"], "launch-notes")
        self.assertEqual(col["entries"][0]["values"]["price"], 199)
        self.assertEqual(col["pagination"]["total"], 1)

        media = client.get_media("11111111-1111-4111-8111-111111111111", w=800, fmt="webp")
        self.assertEqual(media["asset"]["id"], "11111111-1111-4111-8111-111111111111")

        with self.assertRaises(ContentApiError) as ctx:
            client.get_collection("missing")
        self.assertEqual(ctx.exception.status, 404)
        self.assertEqual(ctx.exception.code, "unknown_collection")

    def test_iter_collection_and_retry_over_http(self) -> None:
        state = {"retry_calls": 0, "bad_req_calls": 0, "pages": []}

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args) -> None:
                return

            def do_GET(self) -> None:
                parsed = urllib.parse.urlparse(self.path)
                qs = urllib.parse.parse_qs(parsed.query)
                if parsed.path == "/api/content/v1/collections/articles":
                    page = qs.get("page", ["1"])[0]
                    state["pages"].append(page)
                    payload = MULTI_PAGE["page2"] if page == "2" else MULTI_PAGE["page1"]
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps(payload).encode("utf-8"))
                    return
                if parsed.path == "/api/content/v1/collections/rate-limited":
                    state["retry_calls"] += 1
                    if state["retry_calls"] == 1:
                        self.send_response(429)
                        self.send_header("Content-Type", "application/json")
                        self.end_headers()
                        self.wfile.write(json.dumps({"error": {"code": "rate_limited", "message": "Slow down"}}).encode("utf-8"))
                        return
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps(MULTI_PAGE["page2"]).encode("utf-8"))
                    return
                if parsed.path == "/api/content/v1/collections/bad-request":
                    state["bad_req_calls"] += 1
                    self.send_response(400)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": {"code": "bad_query", "message": "Invalid filter"}}).encode("utf-8"))
                    return
                self.send_response(404)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(FIXTURE["errorResponse"]).encode("utf-8"))

        srv = HTTPServer(("127.0.0.1", 0), Handler)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            sleeps = []
            client = PerqzContentClient(
                "pzc_test_key",
                base_url=f"http://127.0.0.1:{srv.server_port}",
                max_retries=2,
                base_delay_ms=1,
                max_delay_ms=5,
                sleep_fn=lambda s: sleeps.append(s),
            )
            slugs = [e["slug"] for e in client.iter_collection("articles", page_size=2)]
            self.assertEqual(slugs, ["first-post", "second-post", "third-post"])
            self.assertEqual(state["pages"], ["1", "2"])

            recovered = client.get_collection("rate-limited")
            self.assertEqual(recovered["entries"][0]["slug"], "third-post")
            self.assertEqual(state["retry_calls"], 2)
            self.assertEqual(len(sleeps), 1)

            with self.assertRaises(ContentApiError) as ctx:
                client.get_collection("bad-request")
            self.assertEqual(ctx.exception.status, 400)
            self.assertEqual(ctx.exception.code, "bad_query")
            self.assertEqual(state["bad_req_calls"], 1)
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    unittest.main()
