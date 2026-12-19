import json
import os
import unittest
import urllib.parse

from client import ContentApiError, PerqzContentClient

VECTORS_PATH = os.path.join(os.path.dirname(__file__), "..", "conformance", "vectors.json")
with open(VECTORS_PATH, "r", encoding="utf-8") as f:
    VECTORS = json.load(f)


class ConformanceTest(unittest.TestCase):
    def test_query_and_response_conformance(self) -> None:
        for qv in VECTORS["queryVectors"]:
            seen = []

            def fake_fetch(url: str, _headers: dict):
                seen.append(url)
                return 200, json.dumps(VECTORS["collectionVector"]["body"])

            client = PerqzContentClient("pzc_conformance_key", fetch_impl=fake_fetch)
            inp = qv["input"]
            client.get_collection(
                qv["slug"],
                locale=inp.get("locale"),
                populate=inp.get("populate"),
                fields=inp.get("fields"),
                sort=inp.get("sort"),
                page=inp.get("page"),
                page_size=inp.get("pageSize"),
                filters=inp.get("filters"),
            )
            parsed = urllib.parse.urlparse(seen[0])
            self.assertEqual(parsed.path, qv["expectedPath"])
            qs = urllib.parse.parse_qs(parsed.query)
            for k, v in qv["expectedQueryParams"].items():
                self.assertEqual(qs.get(k), [v], f"query param {k} mismatch")

        cv = VECTORS["collectionVector"]
        col_client = PerqzContentClient(
            "pzc_conformance_key",
            fetch_impl=lambda _url, _headers: (cv["status"], json.dumps(cv["body"])),
        )
        col = col_client.get_collection(cv["slug"])
        self.assertEqual(col["locale"], cv["expected"]["locale"])
        self.assertEqual(len(col["entries"]), cv["expected"]["entryCount"])
        self.assertEqual(col["entries"][0]["slug"], cv["expected"]["firstSlug"])
        self.assertEqual(col["pagination"]["total"], cv["expected"]["total"])

        for ev in VECTORS["errorVectors"]:
            err_client = PerqzContentClient(
                "pzc_conformance_key",
                fetch_impl=lambda _url, _headers, ev=ev: (ev["status"], json.dumps(ev["body"])),
            )
            with self.assertRaises(ContentApiError) as ctx:
                err_client.get_collection(ev["slug"])
            self.assertEqual(ctx.exception.status, ev["expected"]["status"])
            self.assertEqual(ctx.exception.code, ev["expected"]["code"])
            self.assertEqual(ctx.exception.message, ev["expected"]["message"])


if __name__ == "__main__":
    unittest.main()
