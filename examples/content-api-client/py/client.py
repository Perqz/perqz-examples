import json
import random
import time
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple, Union
import urllib.error
import urllib.parse
import urllib.request


class ContentApiError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def build_collection_query(
    locale: Optional[str] = None,
    populate: Optional[Union[str, List[str]]] = None,
    fields: Optional[List[str]] = None,
    sort: Optional[str] = None,
    page: Optional[int] = None,
    page_size: Optional[int] = None,
    filters: Optional[Dict[str, Union[str, Dict[str, Any]]]] = None,
) -> str:
    pairs: List[Tuple[str, str]] = []
    if locale:
        pairs.append(("locale", locale))
    if populate:
        pairs.append(("populate", ",".join(populate) if isinstance(populate, list) else populate))
    if fields:
        pairs.append(("fields", ",".join(fields)))
    if sort:
        pairs.append(("sort", sort))
    if page is not None:
        pairs.append(("page", str(page)))
    if page_size is not None:
        pairs.append(("pageSize", str(page_size)))
    if filters:
        for field, spec in filters.items():
            if isinstance(spec, str):
                pairs.append((f"filters[{field}][$eq]", spec))
            else:
                for op, val in spec.items():
                    if val is not None:
                        pairs.append((f"filters[{field}][{op}]", str(val)))
    qs = urllib.parse.urlencode(pairs)
    return f"?{qs}" if qs else ""


FetchLike = Callable[[str, Dict[str, str]], Tuple[int, str]]


def _default_fetch(url: str, headers: Dict[str, str]) -> Tuple[int, str]:
    req = urllib.request.Request(url, method="GET", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status, resp.read().decode("utf-8")
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode("utf-8")


def _is_retryable_status(status: int) -> bool:
    return status == 429 or 500 <= status <= 599


def _compute_backoff_ms(attempt: int, base_delay_ms: int, max_delay_ms: int) -> float:
    cap = min(max_delay_ms, base_delay_ms * (2**attempt))
    return cap * (0.5 + random.random() * 0.5)


class PerqzContentClient:
    def __init__(
        self,
        content_key: str,
        base_url: str = "https://perqz.in",
        fetch_impl: Optional[FetchLike] = None,
        max_retries: int = 3,
        base_delay_ms: int = 250,
        max_delay_ms: int = 5000,
        sleep_fn: Optional[Callable[[float], None]] = None,
    ) -> None:
        self.content_key = content_key
        self.base_url = base_url.rstrip("/")
        self._fetch = fetch_impl or _default_fetch
        self.max_retries = max(0, max_retries)
        self.base_delay_ms = max(0, base_delay_ms)
        self.max_delay_ms = max(0, max_delay_ms)
        self._sleep = sleep_fn or time.sleep

    def _get_json(self, path: str) -> Dict[str, Any]:
        for attempt in range(self.max_retries + 1):
            status, raw = self._fetch(
                f"{self.base_url}{path}",
                {"X-Perqz-Key": self.content_key, "Accept": "application/json"},
            )
            data = json.loads(raw) if raw else {}
            if 200 <= status < 300:
                return data
            if _is_retryable_status(status) and attempt < self.max_retries:
                delay_ms = _compute_backoff_ms(attempt, self.base_delay_ms, self.max_delay_ms)
                if delay_ms > 0:
                    self._sleep(delay_ms / 1000.0)
                continue
            err = data.get("error") if isinstance(data, dict) else None
            code = err.get("code", "http_error") if isinstance(err, dict) else "http_error"
            msg = err.get("message", f"HTTP {status}") if isinstance(err, dict) else f"HTTP {status}"
            raise ContentApiError(status, code, msg)
        raise ContentApiError(500, "retry_exhausted", "Retry loop exhausted")

    def list_collections(self) -> Dict[str, Any]:
        return self._get_json("/api/content/v1/collections")

    def get_collection(
        self,
        slug: str,
        locale: Optional[str] = None,
        populate: Optional[Union[str, List[str]]] = None,
        fields: Optional[List[str]] = None,
        sort: Optional[str] = None,
        page: Optional[int] = None,
        page_size: Optional[int] = None,
        filters: Optional[Dict[str, Union[str, Dict[str, Any]]]] = None,
    ) -> Dict[str, Any]:
        qs = build_collection_query(locale, populate, fields, sort, page, page_size, filters)
        return self._get_json(f"/api/content/v1/collections/{urllib.parse.quote(slug)}{qs}")

    def iter_collection(
        self,
        slug: str,
        locale: Optional[str] = None,
        populate: Optional[Union[str, List[str]]] = None,
        fields: Optional[List[str]] = None,
        sort: Optional[str] = None,
        page: Optional[int] = None,
        page_size: Optional[int] = None,
        filters: Optional[Dict[str, Union[str, Dict[str, Any]]]] = None,
    ) -> Iterator[Dict[str, Any]]:
        cur_page = page if page is not None else 1
        while True:
            res = self.get_collection(
                slug,
                locale=locale,
                populate=populate,
                fields=fields,
                sort=sort,
                page=cur_page,
                page_size=page_size,
                filters=filters,
            )
            entries = res.get("entries") or []
            for entry in entries:
                yield entry
            pagination = res.get("pagination")
            if (
                not isinstance(pagination, dict)
                or pagination.get("page", cur_page) >= pagination.get("pageCount", 1)
                or len(entries) == 0
            ):
                break
            cur_page += 1

    def get_business(self) -> Dict[str, Any]:
        return self._get_json("/api/content/v1/business")

    def list_items(self, locale: Optional[str] = None) -> Dict[str, Any]:
        qs = f"?locale={urllib.parse.quote(locale)}" if locale else ""
        return self._get_json(f"/api/content/v1/items{qs}")

    def list_offers(self, locale: Optional[str] = None) -> Dict[str, Any]:
        qs = f"?locale={urllib.parse.quote(locale)}" if locale else ""
        return self._get_json(f"/api/content/v1/offers{qs}")

    def list_listings(self, locale: Optional[str] = None) -> Dict[str, Any]:
        qs = f"?locale={urllib.parse.quote(locale)}" if locale else ""
        return self._get_json(f"/api/content/v1/listings{qs}")

    def list_pages(self, locale: Optional[str] = None) -> Dict[str, Any]:
        qs = f"?locale={urllib.parse.quote(locale)}" if locale else ""
        return self._get_json(f"/api/content/v1/pages{qs}")

    def get_page(self, slug: str, locale: Optional[str] = None) -> Dict[str, Any]:
        qs = f"?locale={urllib.parse.quote(locale)}" if locale else ""
        return self._get_json(f"/api/content/v1/pages/{urllib.parse.quote(slug)}{qs}")

    def get_media(
        self,
        asset_id: str,
        w: Optional[int] = None,
        h: Optional[int] = None,
        q: Optional[int] = None,
        resize: Optional[str] = None,
        fmt: Optional[str] = None,
    ) -> Dict[str, Any]:
        pairs: List[Tuple[str, str]] = []
        if w is not None:
            pairs.append(("w", str(w)))
        if h is not None:
            pairs.append(("h", str(h)))
        if q is not None:
            pairs.append(("q", str(q)))
        if resize:
            pairs.append(("resize", resize))
        if fmt:
            pairs.append(("format", fmt))
        qs = urllib.parse.urlencode(pairs)
        return self._get_json(
            f"/api/content/v1/media/{urllib.parse.quote(asset_id)}{'?' + qs if qs else ''}"
        )
