#!/usr/bin/env python3
"""Expand a TSV list of video/playlist URLs into TV90 video metadata.

Input may be:
  * a TSV with a URL/Link column (other TV90 columns are preserved),
  * a plain text/TSV list with one URL per line, or
  * the headerless four-column form: VIDEO_ID, URL, yes/no, PLAYLIST_NAME.

Playlist URLs are expanded with yt-dlp's flat-playlist mode. Each resulting
video is queried individually with downloading disabled. Crucially, metadata
already present in each flat-playlist entry (especially its title) is retained
when the individual video query fails or omits fields.

Usage:
  py tv90-enrich-list-fixed.py lista.tsv
  py tv90-enrich-list-fixed.py lista.tsv lista_enriquecida.tsv

A URL such as https://www.youtube.com/watch?v=VIDEO_ID is a single-video URL.
To expand a playlist, provide its playlist ID, for example:
  https://www.youtube.com/playlist?list=PLAYLIST_ID
  https://www.youtube.com/watch?v=VIDEO_ID&list=PLAYLIST_ID
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

SOCKET_TIMEOUT = 30
RETRIES = 3
VIDEO_TIMEOUT = 180
PLAYLIST_TIMEOUT = 900

YTDLP_COMMAND = ["yt-dlp"] if shutil.which("yt-dlp") else [sys.executable, "-m", "yt_dlp"]

TV90_FIELDS = [
    "id",
    "title",
    "duration",
    "duration_string",
    "upload_date",
    "upload_date_iso",
    "channel",
    "channel_id",
    "tv90_channel",
    "url",
    "dia",
    "horarios",
    "kids",
    "musica",
    "is_original_entry",
]
PLAYLIST_FIELD = "playlist_name"
ORGANIZED_NAME_FIELD = "organized_name"
OUTPUT_FIELDS = TV90_FIELDS + [PLAYLIST_FIELD, ORGANIZED_NAME_FIELD]

URL_HEADER_NAMES = {
    "url", "urls", "link", "links", "video_url", "playlist_url",
    "youtube_url", "video", "playlist", "address", "endereco", "url_video",
}


def _decode_process_output(raw: bytes | None) -> str:
    """Decode yt-dlp output, preferring the UTF-8 requested on the CLI."""
    if not raw:
        return ""
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", errors="replace")


def _mojibake_score(value: str) -> int:
    patterns = ("Ã", "Â", "â€", "â€™", "â€œ", "ðŸ", "ï»¿", "\ufffd")
    return sum(value.count(pattern) for pattern in patterns)


def repair_mojibake(value: Any) -> Any:
    """Repair common UTF-8-as-Western-encoding artifacts without altering good text."""
    if not isinstance(value, str):
        return value

    repaired = value
    for _ in range(3):
        before_score = _mojibake_score(repaired)
        if before_score == 0:
            break
        candidates: list[str] = []
        for encoding in ("cp1252", "latin-1"):
            try:
                candidates.append(repaired.encode(encoding).decode("utf-8"))
            except (UnicodeEncodeError, UnicodeDecodeError):
                continue
        if not candidates:
            break
        candidate = min(candidates, key=_mojibake_score)
        if _mojibake_score(candidate) >= before_score:
            break
        repaired = candidate
    return repaired


def repair_mojibake_tree(value: Any) -> Any:
    if isinstance(value, str):
        return repair_mojibake(value)
    if isinstance(value, list):
        return [repair_mojibake_tree(item) for item in value]
    if isinstance(value, tuple):
        return tuple(repair_mojibake_tree(item) for item in value)
    if isinstance(value, dict):
        return {
            repair_mojibake(key) if isinstance(key, str) else key: repair_mojibake_tree(item)
            for key, item in value.items()
        }
    return value


def run_ytdlp(command: list[str], timeout: int) -> tuple[dict[str, Any] | None, str | None]:
    """Run yt-dlp and parse its single-JSON result."""
    try:
        completed = subprocess.run(
            command,
            capture_output=True,
            text=False,
            timeout=timeout,
            check=False,
        )
    except FileNotFoundError:
        return None, "yt-dlp was not found. Install it or add it to PATH."
    except subprocess.TimeoutExpired:
        return None, f"yt-dlp timed out after {timeout} seconds."
    except OSError as exc:
        return None, f"Could not run yt-dlp: {exc}"

    stdout = _decode_process_output(completed.stdout)
    stderr = _decode_process_output(completed.stderr)
    if completed.returncode != 0:
        detail = (stderr or stdout or "yt-dlp returned an error").strip()
        return None, detail[-1800:]

    output = stdout.strip()
    if not output:
        return None, "yt-dlp returned no JSON data."
    try:
        data = json.loads(output)
    except json.JSONDecodeError as exc:
        sample = output[:300].replace("\n", " ")
        return None, f"Could not parse yt-dlp JSON output: {exc}. Output begins: {sample!r}"

    if not isinstance(data, dict):
        return None, "yt-dlp returned JSON, but it was not an object."
    return repair_mojibake_tree(data), None


def query_video(video_id: str, url: str) -> tuple[dict[str, Any] | None, str | None]:
    """Query one video's metadata without downloading the video."""
    command = [
        *YTDLP_COMMAND,
        "--ignore-config",
        "--no-warnings",
        "--encoding", "utf-8",
        "--no-progress",
        "--no-playlist",
        "--skip-download",
        "--dump-single-json",
        "--socket-timeout", str(SOCKET_TIMEOUT),
        "--retries", str(RETRIES),
        "--extractor-retries", str(RETRIES),
        "--fragment-retries", "0",
        url,
    ]
    data, error = run_ytdlp(command, VIDEO_TIMEOUT)
    if data is None:
        return None, f"Video {video_id or url}: {error}"
    return data, None


def query_playlist(url: str) -> tuple[dict[str, Any] | None, str | None]:
    """Read playlist title and flat entries without downloading video contents."""
    command = [
        *YTDLP_COMMAND,
        "--ignore-config",
        "--no-warnings",
        "--ignore-errors",
        "--encoding", "utf-8",
        "--no-progress",
        "--flat-playlist",
        "--dump-single-json",
        "--socket-timeout", str(SOCKET_TIMEOUT),
        "--retries", str(RETRIES),
        "--extractor-retries", str(RETRIES),
        "--fragment-retries", "0",
        url,
    ]
    data, error = run_ytdlp(command, PLAYLIST_TIMEOUT)
    if data is None:
        return None, f"Playlist {url}: {error}"
    entries = data.get("entries")
    if not isinstance(entries, list):
        return None, (
            "The URL was not returned as a playlist, or yt-dlp returned no playlist entries. "
            f"Use a URL containing list=PLAYLIST_ID: {url}"
        )
    return data, None


def is_playlist_url(url: str) -> bool:
    """Recognize YouTube playlist URLs and watch URLs carrying a list ID."""
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    return bool(query.get("list")) or parsed.path.rstrip("/").lower().endswith("/playlist")


def youtube_video_id_from_url(url: str) -> str:
    parsed = urlparse(url)
    query = parse_qs(parsed.query)
    if query.get("v"):
        return query["v"][0]
    if parsed.netloc.lower().endswith("youtu.be"):
        return parsed.path.strip("/").split("/")[0]
    for prefix in ("/shorts/", "/embed/", "/live/"):
        if parsed.path.startswith(prefix):
            return parsed.path[len(prefix):].split("/")[0]
    return ""


def entry_video_url(entry: dict[str, Any]) -> str:
    """Get a usable video URL from a flat-playlist entry."""
    for key in ("webpage_url", "original_url", "url"):
        value = entry.get(key)
        if isinstance(value, str) and value.startswith(("http://", "https://")):
            return value
    video_id = entry.get("id")
    if video_id:
        return f"https://www.youtube.com/watch?v={video_id}"
    return ""


def merge_playlist_entry_metadata(
    video_data: dict[str, Any] | None,
    entry: dict[str, Any],
    video_url: str,
) -> dict[str, Any]:
    """Merge detailed video metadata over flat-entry metadata, keeping fallbacks.

    Flat playlist entries commonly already contain a title. The former code
    threw that object away after querying the video, so a failed/incomplete
    video query produced an empty title. This merge keeps entry fields unless
    the full video result supplies a non-empty replacement.
    """
    merged = dict(entry)
    for key, value in (video_data or {}).items():
        if value is not None and value != "":
            merged[key] = value

    merged["id"] = (
        (video_data or {}).get("id")
        or entry.get("id")
        or youtube_video_id_from_url(video_url)
        or ""
    )
    merged["title"] = (video_data or {}).get("title") or entry.get("title") or ""
    merged["webpage_url"] = (
        (video_data or {}).get("webpage_url")
        or entry.get("webpage_url")
        or video_url
    )
    return merged


def normalize_header(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (value or "").strip().lower()).strip("_")


def find_url_column(headers: list[str]) -> str | None:
    for header in headers:
        if normalize_header(header) in URL_HEADER_NAMES:
            return header
    return None


def find_url_in_values(values: list[str]) -> str:
    for value in values:
        candidate = (value or "").strip()
        if candidate.startswith(("http://", "https://")):
            return candidate
    return ""


def infer_headerless_source(cells: list[str], url_index: int, url: str) -> dict[str, str]:
    """Preserve the user's observed headerless: ID, URL, yes/no, playlist-name row.

    This is deliberately narrow: it only applies when column 1 is the same
    YouTube video ID found in column 2, and column 3 is a yes/no-style flag.
    """
    source: dict[str, str] = {}
    if url_index != 1 or len(cells) < 4:
        return source

    supplied_id = cells[0].strip()
    actual_id = youtube_video_id_from_url(url)
    flag = cells[2].strip().lower()
    if supplied_id and supplied_id == actual_id and flag in {"yes", "no", "true", "false", "1", "0"}:
        source["id"] = supplied_id
        label = cells[3].strip()
        if label:
            source[PLAYLIST_FIELD] = label
    return source


def read_input(path: Path) -> list[tuple[str, dict[str, str]]]:
    """Read URLs, preserving named columns or the recognized headerless row format."""
    raw = path.read_bytes()
    try:
        decoded = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = raw.decode("cp1252")
    rows = list(csv.reader(io.StringIO(decoded, newline=""), delimiter="\t"))
    if not rows:
        raise ValueError(f"Input file is empty: {path}")

    rows = [[repair_mojibake(cell) for cell in row] for row in rows]
    first_row = [cell.strip() for cell in rows[0]]
    url_header = find_url_column(first_row)
    has_header = url_header is not None
    output: list[tuple[str, dict[str, str]]] = []

    if has_header:
        headers = first_row
        url_index = headers.index(url_header)
        for line_number, cells in enumerate(rows[1:], start=2):
            if not any(cell.strip() for cell in cells):
                continue
            source: dict[str, str] = {}
            for index, header in enumerate(headers):
                if index < len(cells):
                    source[normalize_header(header)] = cells[index]
            url = cells[url_index].strip() if url_index < len(cells) else ""
            if not url:
                url = find_url_in_values(cells)
            if url:
                output.append((url, source))
            else:
                print(f"[SKIP] Input row {line_number} has no URL.", file=sys.stderr)
    else:
        for line_number, cells in enumerate(rows, start=1):
            if not any(cell.strip() for cell in cells):
                continue
            url = find_url_in_values(cells)
            if url:
                source = infer_headerless_source(cells, cells.index(url), url)
                output.append((url, source))
            else:
                print(f"[SKIP] Input row {line_number} has no HTTP(S) URL.", file=sys.stderr)

    if not output:
        raise ValueError("No URLs were found. Add a URL/Link column or one URL per line.")
    return output


def source_value(source: dict[str, str], field: str) -> str:
    return source.get(normalize_header(field), "")


def format_duration(seconds: Any) -> str:
    if seconds is None or seconds == "":
        return ""
    try:
        total = max(0, int(round(float(seconds))))
    except (TypeError, ValueError, OverflowError):
        return ""
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    return f"{hours}:{minutes:02d}:{secs:02d}" if hours else f"{minutes}:{secs:02d}"


def iso_date(upload_date: Any) -> str:
    """Normalize yt-dlp date values to YYYY-MM-DD without guessing relative dates."""
    if upload_date is None or upload_date == "":
        return ""
    if isinstance(upload_date, (int, float)) and not isinstance(upload_date, bool):
        try:
            return datetime.fromtimestamp(float(upload_date), tz=timezone.utc).date().isoformat()
        except (OverflowError, OSError, ValueError):
            return ""
    text = str(upload_date).strip()
    for fmt in ("%Y%m%d", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            pass
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        return ""


def extract_upload_date(metadata: dict[str, Any] | None, fallback: dict[str, Any] | None = None) -> str:
    keys = (
        "upload_date", "release_date", "upload_date_iso", "release_date_iso",
        "upload_timestamp", "release_timestamp", "timestamp",
        "published_at", "publishedAt", "published_time",
    )
    candidates = (metadata or {}, (metadata or {}).get("_playlist_entry_date_fallback", {}), fallback or {})
    for candidate in candidates:
        for key in keys:
            normalized = iso_date(candidate.get(key))
            if normalized:
                return normalized.replace("-", "")
    return ""


def metadata_to_row(
    metadata: dict[str, Any] | None,
    url: str,
    source: dict[str, str],
    playlist_name: str,
    is_original_entry: bool = True,
) -> dict[str, str]:
    data = metadata or {}
    duration = data.get("duration")
    upload_date = extract_upload_date(data) or source_value(source, "upload_date")

    try:
        duration_text = source_value(source, "duration") if duration is None else str(int(round(float(duration))))
    except (TypeError, ValueError, OverflowError):
        duration_text = source_value(source, "duration")
    duration_string = data.get("duration_string") or format_duration(duration) or source_value(source, "duration_string")

    row = {field: source_value(source, field) for field in TV90_FIELDS}
    if not row.get("tv90_channel") and source_value(source, "tv90_channel_number"):
        row["tv90_channel"] = "|" + source_value(source, "tv90_channel_number")

    row.update({
        "id": str(data.get("id") or source_value(source, "id") or ""),
        "title": str(data.get("title") or source_value(source, "title") or ""),
        "duration": duration_text,
        "duration_string": str(duration_string),
        "upload_date": str(upload_date),
        "upload_date_iso": str(data.get("upload_date_iso") or iso_date(upload_date) or source_value(source, "upload_date_iso")),
        "channel": str(data.get("channel") or data.get("uploader") or source_value(source, "channel") or ""),
        "channel_id": str(data.get("channel_id") or data.get("uploader_id") or source_value(source, "channel_id") or ""),
        "url": str(data.get("webpage_url") or data.get("original_url") or url),
    })

    for field in ("tv90_channel", "dia", "horarios", "kids", "musica"):
        row[field] = source_value(source, field)
    if source_value(source, "tv90_channel_number"):
        channel_value = row.get("tv90_channel", "")
        if "|" not in channel_value:
            row["tv90_channel"] = (
                f"{channel_value}|{source_value(source, 'tv90_channel_number')}"
                if channel_value else "|" + source_value(source, "tv90_channel_number")
            )

    row[PLAYLIST_FIELD] = repair_mojibake(playlist_name or source_value(source, PLAYLIST_FIELD))
    row[ORGANIZED_NAME_FIELD] = source_value(source, ORGANIZED_NAME_FIELD)
    row["is_original_entry"] = "yes" if is_original_entry else "no"
    return {key: repair_mojibake(value) for key, value in row.items()}


def process_input(input_path: Path, output_path: Path) -> None:
    input_items = read_input(input_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    video_cache: dict[str, dict[str, Any] | None] = {}
    errors: list[str] = []
    total_rows = 0
    total_urls = len(input_items)

    with output_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=OUTPUT_FIELDS,
            delimiter="\t",
            quoting=csv.QUOTE_MINIMAL,
            lineterminator="\n",
            extrasaction="ignore",
        )
        writer.writeheader()
        handle.flush()

        for source_index, (url, source) in enumerate(input_items, start=1):
            print(f"[{source_index}/{total_urls}] Reading: {url}")

            if is_playlist_url(url):
                playlist_data, error = query_playlist(url)
                if playlist_data is None:
                    errors.append(error or f"Could not read playlist: {url}")
                    print(f"[ERROR] {errors[-1]}", file=sys.stderr)
                    continue

                playlist_name = str(playlist_data.get("title") or source_value(source, PLAYLIST_FIELD) or "")
                entries = playlist_data.get("entries") or []
                print(f"  Playlist: {playlist_name or '(untitled)'} | entries: {len(entries)}")

                for entry_index, entry in enumerate(entries, start=1):
                    if not isinstance(entry, dict):
                        continue
                    video_url = entry_video_url(entry)
                    video_id = str(entry.get("id") or "")
                    if not video_url:
                        errors.append(f"Playlist {playlist_name!r}, entry {entry_index}: missing video URL/ID")
                        continue

                    cache_key = f"youtube:{video_id}" if video_id else video_url
                    if cache_key not in video_cache:
                        video_data, video_error = query_video(video_id, video_url)
                        video_cache[cache_key] = video_data
                        if video_error:
                            errors.append(video_error)
                            print(f"  [WARN] {video_error}; keeping flat-playlist metadata", file=sys.stderr)

                    # Keep entry metadata (notably its title) if the individual
                    # video lookup failed or omitted those fields.
                    row_metadata = merge_playlist_entry_metadata(
                        video_cache[cache_key], entry, video_url
                    )
                    if not extract_upload_date(row_metadata):
                        row_metadata["_playlist_entry_date_fallback"] = entry

                    row = metadata_to_row(
                        row_metadata,
                        video_url,
                        source,
                        playlist_name,
                        is_original_entry=False,
                    )
                    if not row["id"]:
                        row["id"] = video_id
                    writer.writerow(row)
                    handle.flush()
                    total_rows += 1
                    print(f"  [{entry_index}/{len(entries)}] {row['title'] or row['id'] or video_url}")
            else:
                playlist_name = source_value(source, PLAYLIST_FIELD)
                if playlist_name:
                    print(
                        "  Note: this URL has no list= parameter; treating it as one video "
                        "and preserving the supplied playlist name."
                    )
                video_id = source_value(source, "id") or youtube_video_id_from_url(url)
                video_data, error = query_video(video_id, url)
                if error:
                    errors.append(error)
                    print(f"[ERROR] {error}", file=sys.stderr)
                row = metadata_to_row(video_data, url, source, playlist_name, is_original_entry=True)
                if not row["id"]:
                    row["id"] = video_id
                writer.writerow(row)
                handle.flush()
                total_rows += 1

    print()
    print(f"Finished. Input URLs: {total_urls} | Output video rows: {total_rows}")
    print(f"Output: {output_path}")
    error_path = output_path.with_suffix(output_path.suffix + ".errors.txt")
    if errors:
        print(f"Warnings/errors: {len(errors)} (see messages above)")
        error_path.write_text("\n".join(errors) + "\n", encoding="utf-8")
        print(f"Error log: {error_path}")
    elif error_path.exists():
        error_path.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Expand video and playlist URLs into TV90 metadata TSV."
    )
    parser.add_argument("input", nargs="?", help="Input URL list TSV/TXT (for example lista.tsv)")
    parser.add_argument("output", nargs="?", help="Output TSV (default: <input>_enriquecida.tsv)")
    args = parser.parse_args()

    if not args.input:
        print("TV90 URL list metadata extractor")
        args.input = input("Input file [lista.tsv]: ").strip() or "lista.tsv"

    input_path = Path(args.input).expanduser()
    if not input_path.is_file():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 2
    output_path = Path(args.output).expanduser() if args.output else input_path.with_name(
        f"{input_path.stem}_enriquecida.tsv"
    )

    sample = "Chaves: A Troca De Chap\u00c3\u00a9us (1974) - Parte 2/2 - SBT HD"
    repaired_sample = repair_mojibake(sample)
    if repaired_sample != "Chaves: A Troca De Chap\u00e9us (1974) - Parte 2/2 - SBT HD":
        print("Error: UTF-8/mojibake repair self-test failed.", file=sys.stderr)
        return 3

    try:
        process_input(input_path, output_path)
    except (OSError, ValueError, csv.Error) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, OSError):
            pass
    raise SystemExit(main())