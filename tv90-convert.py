#!/usr/bin/env python3
"""Convert TV90's nested JSON format to a simple, reversible flat TSV.

Usage:
  py tv90-convert.py
  py tv90-convert.py json-to-tsv input.json [output.tsv]
  py tv90-convert.py tsv-to-json input.tsv [output.json]

TSV -> JSON also creates a sibling JavaScript data bundle by default. The JS
bundle can be loaded with a normal <script src="..."> tag, including from
file://, where browsers commonly block fetch/XHR for local JSON files.

Run without arguments for an interactive menu. Missing input paths are
requested interactively; the output path can be accepted at its default.

The TSV contains one row per video and exactly these columns, in this order:
  id, title, duration, duration_string, upload_date, upload_date_iso,
  channel, channel_id, tv90_channel (display name|number), url, dia,
  horarios, kids, musica, playlist, show_name

A companion <name>.tv90meta.json file preserves information that is not in
those columns (for example descriptions, empty channels, hidden_channels and
root metadata). Keep that sidecar next to the TSV for a lossless round-trip.
Only Python's standard library is required.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

BASE_COLUMNS = [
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
]

# Canonical expanded schema. `show_name` is the program/series name used by
# TV90 random selection. Do not use the legacy `show_aname` spelling.
COLUMNS = BASE_COLUMNS + ["playlist", "show_name"]

# Older exports kept the channel number in a separate TSV column. Accept both
# that 15/17-column layout and the newer combined `TV Globo|5` layout.
LEGACY_SEPARATE_CHANNEL_COLUMNS = [
    "id", "title", "duration", "duration_string", "upload_date",
    "upload_date_iso", "channel", "channel_id", "tv90_channel",
    "tv90_channel_number", "url", "dia", "horarios", "kids", "musica",
]
LEGACY_SEPARATE_CHANNEL_COLUMNS_FULL = (
    LEGACY_SEPARATE_CHANNEL_COLUMNS + ["playlist", "show_name"]
)
SUPPORTED_HEADERS = (
    tuple(COLUMNS), tuple(BASE_COLUMNS),
    tuple(LEGACY_SEPARATE_CHANNEL_COLUMNS),
    tuple(LEGACY_SEPARATE_CHANNEL_COLUMNS_FULL),
)

STRING_FIELDS = {
    "id", "title", "duration_string", "upload_date", "upload_date_iso",
    "channel", "channel_id", "tv90_channel", "url", "dia",
    "playlist", "show_name",
}
INT_FIELDS = {"duration"}
BOOL_FIELDS = {"kids", "musica"}
JSON_FIELDS = {"horarios"}
SIDECAR_FORMAT = "tv90-flat-tsv-sidecar-v1"

# Human-readable TSV labels. JSON keeps TV90's original canonical channel IDs.
CHANNEL_LABELS = {
    "CULTURA": "TV Cultura", "SBT": "SBT", "GLOBO": "TV Globo",
    "RECORD": "Record", "MANCHETE": "Manchete", "BAND": "Band", "MTV": "MTV",
}
CHANNEL_CODES = {label.casefold(): code for code, label in CHANNEL_LABELS.items()}

def format_channel(canal: Any, numero: Any) -> str:
    code = "" if canal is None else str(canal).strip()
    label = CHANNEL_LABELS.get(code.upper(), code)
    number = "" if numero is None else str(numero).strip()
    return f"{label}|{number}" if label and number else label or (f"|{number}" if number else "")

def parse_channel(value: str) -> tuple[str, Any]:
    """Parse the combined `Display name|number` TSV cell."""
    if "|" in value:
        label, number = value.rsplit("|", 1)
    else:
        label, number = value, ""
    label = label.strip()
    number = number.strip()
    canal = CHANNEL_CODES.get(label.casefold(), label)
    if number:
        try:
            numero: Any = int(number)
        except ValueError:
            numero = number
    else:
        numero = None
    return canal, numero


def json_cell(value: Any) -> str:
    """Compact JSON representation suitable for a single TSV cell."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def encode_cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (list, dict)):
        return json_cell(value)
    return str(value)


def parse_cell(field: str, raw: str, row_number: int) -> Any:
    """Parse a TSV cell according to the TV90 field's expected JSON type."""
    if raw == "":
        # Empty means absent, not false/zero/empty-array. Sidecar-backed rows
        # still retain their exact original value when a cell was untouched.
        return None
    if field in STRING_FIELDS:
        return raw
    try:
        if field in INT_FIELDS:
            return int(raw.strip())
        if field in BOOL_FIELDS:
            lowered = raw.strip().casefold()
            bool_values = {"true": True, "false": False, "sim": True, "não": False, "nao": False, "1": True, "0": False}
            if lowered not in bool_values:
                raise ValueError("expected true/false (also accepts sim/não or 1/0)")
            return bool_values[lowered]
        if field in JSON_FIELDS:
            value = json.loads(raw)
            if field == "horarios" and not isinstance(value, list):
                raise ValueError('expected a JSON array, e.g. ["MANHA","TARDE"]')
            return value
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise ValueError(
            f"TSV row {row_number}, column {field!r}: invalid value {raw!r}: {exc}"
        ) from exc
    return raw


def sidecar_path(tsv_path: Path) -> Path:
    return tsv_path.with_suffix(".tv90meta.json")


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8-sig") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("The JSON root must be an object.")
    channels = data.get("channels", [])
    if not isinstance(channels, list):
        raise ValueError("JSON property 'channels' must be an array.")
    for channel_index, channel in enumerate(channels):
        if not isinstance(channel, dict):
            raise ValueError(f"channels[{channel_index}] must be an object.")
        videos = channel.get("videos", [])
        if not isinstance(videos, list):
            raise ValueError(f"channels[{channel_index}].videos must be an array.")
        for video_index, video in enumerate(videos):
            if not isinstance(video, dict):
                raise ValueError(
                    f"channels[{channel_index}].videos[{video_index}] must be an object."
                )
    return data


def json_to_tsv(input_path: Path, output_path: Path) -> None:
    data = load_json(input_path)
    channels = data.get("channels", [])

    # Build a sidecar keyed by video ID + occurrence number. This is needed
    # because the requested TSV layout intentionally omits descriptions and
    # root/channel metadata, and this particular dataset has duplicate IDs.
    occurrences: defaultdict[str, int] = defaultdict(int)
    video_records: list[dict[str, Any]] = []
    video_count = 0
    for channel_index, channel in enumerate(channels):
        for video_index, video in enumerate(channel.get("videos", [])):
            video_id = str(video.get("id", ""))
            occurrence = occurrences[video_id]
            occurrences[video_id] += 1
            # The nested JSON always has the channel name/number on the parent
            # channel. Some variants omit the duplicated tv90_* properties on
            # individual videos, so populate those TSV cells from the parent.
            # The sidecar still remembers the original video object exactly.
            export_video = dict(video)
            export_video["tv90_channel"] = format_channel(
                export_video.get("tv90_channel", channel.get("canal", "")),
                export_video.get("tv90_channel_number", channel.get("numero", "")),
            )
            video_records.append({
                "id": video_id,
                "occurrence": occurrence,
                "channel_index": channel_index,
                "video_index": video_index,
                "original": video,
                "original_cells": {field: encode_cell(export_video.get(field)) for field in COLUMNS},
            })
            video_count += 1

    sidecar = {
        "format": SIDECAR_FORMAT,
        "root_metadata": {key: value for key, value in data.items() if key != "channels"},
        "channel_templates": [
            {key: value for key, value in channel.items() if key != "videos"}
            for channel in channels
        ],
        "video_records": video_records,
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=COLUMNS,
            delimiter="\t",
            quoting=csv.QUOTE_MINIMAL,
            lineterminator="\n",
            extrasaction="ignore",
        )
        writer.writeheader()
        for channel in channels:
            for video in channel.get("videos", []):
                export_video = dict(video)
                export_video["tv90_channel"] = format_channel(
                    export_video.get("tv90_channel", channel.get("canal", "")),
                    export_video.get("tv90_channel_number", channel.get("numero", "")),
                )
                writer.writerow({field: encode_cell(export_video.get(field)) for field in COLUMNS})

    meta_path = sidecar_path(output_path)
    with meta_path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(sidecar, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    print(f"Converted JSON -> TSV: {input_path} -> {output_path}")
    print(f"TSV columns: {len(COLUMNS)} | Channels: {len(channels)} | Videos: {video_count}")
    print(f"Preservation sidecar: {meta_path}")


def channel_key(canal: Any, numero: Any) -> tuple[str, str]:
    """Normalize channel identifiers for grouping rows back into channels."""
    canal_text = "" if canal is None else str(canal)
    if numero is None or numero == "":
        numero_text = ""
    else:
        numero_text = str(numero)
    return canal_text.casefold(), numero_text


def read_sidecar(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    with path.open("r", encoding="utf-8-sig") as handle:
        data = json.load(handle)
    if not isinstance(data, dict) or data.get("format") != SIDECAR_FORMAT:
        raise ValueError(f"Unrecognized TV90 sidecar format: {path}")
    if not isinstance(data.get("video_records"), list):
        raise ValueError("TV90 sidecar is missing its video_records array.")
    return data


def _is_blank_row(row: list[str]) -> bool:
    return not row or all(not cell.strip() for cell in row)


def _is_separator_row(row: list[str]) -> bool:
    """Visual separator rows (for example a lone ``|``) that carry no data."""
    return bool(row) and all(cell.strip() in {"", "|"} for cell in row)


def _header_schema(row: list[str]) -> tuple[str, ...] | None:
    normalized = tuple(cell.strip().lstrip("\ufeff") for cell in row)
    if normalized in SUPPORTED_HEADERS:
        return normalized
    # Tolerate unrecognized trailing columns (for example an appended
    # ORIGINALENTRIES metadata column): return the longest known schema that
    # is a prefix of the row. This also lets repeated header rows that carry
    # the extra column be recognized and skipped.
    for candidate in sorted(SUPPORTED_HEADERS, key=len, reverse=True):
        if len(normalized) >= len(candidate) and tuple(
            normalized[: len(candidate)]
        ) == candidate:
            return candidate
    return None


def _read_tsv_rows(input_path: Path) -> tuple[list[tuple[int, dict[str, str]]], list[str], int, int]:
    """Read TV90 TSVs with current, legacy, or slightly stale headers.

    A common real-world failure is a 15-column legacy header followed by
    16-column records after ``show_name`` was added. Older versions rejected
    the first such row (often reported as ``TSV row 137 ... found 16``). We
    expand that known legacy schema instead of discarding the entire import.

    Also accepts the current headerless 16-column export, skips blank/repeated
    headers, and pads rows that omit only trailing optional cells.
    """
    with input_path.open("r", encoding="utf-8-sig", newline="") as handle:
        parsed = list(csv.reader(handle, delimiter="\t"))

    first_nonblank_index = next(
        (i for i, row in enumerate(parsed) if not _is_blank_row(row)), None
    )
    if first_nonblank_index is None:
        raise ValueError("The TSV contains no data rows.")

    first_row = parsed[first_nonblank_index]
    detected_header = _header_schema(first_row)
    headered = detected_header is not None
    if headered:
        input_columns = list(detected_header)
        start_index = first_nonblank_index + 1
    else:
        width = len(first_row)
        width_schemas = {
            len(BASE_COLUMNS): tuple(BASE_COLUMNS),
            len(LEGACY_SEPARATE_CHANNEL_COLUMNS): tuple(LEGACY_SEPARATE_CHANNEL_COLUMNS),
            len(COLUMNS): tuple(COLUMNS),
            len(LEGACY_SEPARATE_CHANNEL_COLUMNS_FULL): tuple(LEGACY_SEPARATE_CHANNEL_COLUMNS_FULL),
        }
        schema = width_schemas.get(width)
        if schema is None:
            raise ValueError(
                f"Could not identify TSV columns: first data row has {width} fields; "
                f"supported headerless layouts have {sorted(width_schemas)} fields."
            )
        input_columns = list(schema)
        start_index = first_nonblank_index

    data_rows: list[tuple[int, list[str]]] = []
    blank_count = 0
    repeated_header_count = 0
    for index in range(start_index, len(parsed)):
        row = parsed[index]
        line_number = index + 1
        if _is_blank_row(row) or _is_separator_row(row):
            blank_count += 1
            continue
        if _header_schema(row) is not None:
            repeated_header_count += 1
            continue
        data_rows.append((line_number, row))

    if not data_rows:
        raise ValueError("The TSV contains no video records after removing blank/header rows.")

    max_width = max(len(row) for _, row in data_rows)
    if max_width > len(input_columns):
        extra = max_width - len(input_columns)
        # Data rows may carry unrecognized trailing metadata cells (for
        # example an appended ORIGINALENTRIES column). Ignore those trailing
        # cells instead of aborting, as long as the leading cells align to the
        # full canonical schema.
        if headered and extra == 1 and tuple(input_columns) == tuple(COLUMNS):
            pass
        # Compatibility: an older header may not include the newer trailing
        # show_name field. Preserve the extra value instead of rejecting row.
        elif (
            headered
            and tuple(input_columns) == tuple(LEGACY_SEPARATE_CHANNEL_COLUMNS)
            and extra == 1
        ):
            input_columns.append("show_name")
        # A partially stale header can omit exactly one canonical field. If
        # its remaining fields preserve canonical order, insert that missing
        # name at its canonical position and correctly align all 16 cells.
        elif headered and extra == 1 and all(c in COLUMNS for c in input_columns):
            missing = [c for c in COLUMNS if c not in input_columns]
            if len(missing) == 1:
                candidate = list(input_columns)
                insert_at = COLUMNS.index(missing[0])
                candidate.insert(insert_at, missing[0])
                if [c for c in candidate if c != missing[0]] == input_columns:
                    input_columns = candidate
                else:
                    raise ValueError(
                        f"TSV header has {len(input_columns)} columns but data has "
                        f"{max_width}; cannot safely place the extra field."
                    )
            else:
                raise ValueError(
                    f"TSV header has {len(input_columns)} columns but data has "
                    f"{max_width}; cannot infer the additional field safely."
                )
        else:
            first_bad = next((n, r) for n, r in data_rows if len(r) > len(input_columns))
            line_number, row = first_bad
            raise ValueError(
                f"TSV row {line_number}: detected {len(input_columns)} columns from "
                f"the {'header' if headered else 'first data row'}, but found "
                f"{len(row)}. First cells: {row[:3]!r}. No rows were written. "
                "Check whether the file has a stale header or an unexpected tab "
                "inside a field."
            )

    # Short rows are only padded on the right: those are optional trailing
    # metadata columns (playlist/show_name) in historical exports. Never shift
    # interior columns, because that could silently corrupt URLs or schedules.
    rows: list[tuple[int, dict[str, str]]] = []
    for line_number, row in data_rows:
        if len(row) > len(input_columns):
            extra = len(row) - len(input_columns)
            if (
                headered
                and extra <= 2
                and tuple(input_columns) == tuple(COLUMNS)
            ):
                # Ignore unrecognized trailing metadata cells (for example an
                # appended ORIGINALENTRIES column).
                row = row[: len(input_columns)]
            else:
                raise ValueError(
                    f"TSV row {line_number}: expected {len(input_columns)} columns, "
                    f"found {len(row)}. No rows were written."
                )
        if len(row) < len(input_columns):
            missing = len(input_columns) - len(row)
            if missing > 2:
                raise ValueError(
                    f"TSV row {line_number}: expected {len(input_columns)} columns, "
                    f"found {len(row)} (missing {missing}). No rows were written."
                )
            row = row + [""] * missing

        source = dict(zip(input_columns, row))
        clean = {field: "" for field in COLUMNS}
        for field in COLUMNS:
            if field in source:
                clean[field] = source[field]
        if "tv90_channel_number" in source:
            clean["tv90_channel"] = format_channel(
                source.get("tv90_channel", ""),
                source.get("tv90_channel_number", ""),
            )
        if not clean["tv90_channel"].strip():
            clean["tv90_channel"] = "UNKNOWN"
        rows.append((line_number, clean))

    return rows, input_columns, blank_count, repeated_header_count


def _write_javascript_bundle(json_path: Path, js_path: Path) -> None:
    """Write a browser-loadable JS file that exposes the JSON data globally."""
    with json_path.open("r", encoding="utf-8-sig") as handle:
        data = json.load(handle)
    if not isinstance(data, dict) or not isinstance(data.get("channels"), list):
        raise ValueError("Cannot create JS bundle: JSON must contain a channels array.")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # This is an external .js file (not inline HTML); assigning to window lets
    # the page load the same data with <script src> even under file://.
    js_path.parent.mkdir(parents=True, exist_ok=True)
    with js_path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("/* Generated by tv90-convert.py. Do not edit this file by hand. */\n")
        handle.write("(function (root) {\n  \"use strict\";\n")
        handle.write(f"  var data = {payload};\n")
        handle.write("  root.TV90_LIBRARY_JSON = data;\n")
        handle.write("  if (typeof module !== \"undefined\" && module.exports) module.exports = data;\n")
        handle.write("})(typeof window !== \"undefined\" ? window : (typeof globalThis !== \"undefined\" ? globalThis : this));\n")


def tsv_to_json(input_path: Path, output_path: Path, js_output_path: Path | None = None) -> None:
    meta_path = sidecar_path(input_path)
    sidecar = read_sidecar(meta_path)
    rows, input_columns, blank_count, repeated_header_count = _read_tsv_rows(input_path)

    # Index sidecar records. Exact-cell matching handles duplicate IDs even
    # when duplicate rows have different titles/metadata; ID matching is the
    # fallback when a visible value was edited.
    records_by_id: defaultdict[str, list[dict[str, Any]]] = defaultdict(list)
    if sidecar:
        for record in sidecar["video_records"]:
            records_by_id[str(record.get("id", ""))].append(record)

    used_record_ids: set[int] = set()
    template_channels: list[dict[str, Any]] = []
    channel_index_by_key: dict[tuple[str, str], int] = {}
    root: dict[str, Any] = {}

    if sidecar:
        root_metadata = sidecar.get("root_metadata", {})
        if not isinstance(root_metadata, dict):
            raise ValueError("TV90 sidecar root_metadata must be an object.")
        root = dict(root_metadata)

        templates = sidecar.get("channel_templates", [])
        if not isinstance(templates, list):
            raise ValueError("TV90 sidecar channel_templates must be an array.")
        for template in templates:
            if not isinstance(template, dict):
                raise ValueError("Invalid channel template in TV90 sidecar.")
            channel = dict(template)
            channel["videos"] = []
            index = len(template_channels)
            template_channels.append(channel)
            key = channel_key(channel.get("canal", ""), channel.get("numero"))
            # Keep first match if the source contains duplicate channel labels.
            channel_index_by_key.setdefault(key, index)

    output_channels = template_channels
    new_channel_indices: dict[tuple[str, str], int] = {}
    output_video_count = 0
    skipped_rows = 0

    for row_number, raw_row in rows:
        try:
            # Find the best preserved video record for this row.
            video_id = raw_row["id"]
            matching_record: dict[str, Any] | None = None
            candidates = records_by_id.get(video_id, []) if sidecar else []
    
            for candidate in candidates:
                marker = id(candidate)
                if marker in used_record_ids:
                    continue
                original_cells = candidate.get("original_cells", {})
                old_combined = format_channel(original_cells.get("tv90_channel", ""), original_cells.get("tv90_channel_number", "")) if "tv90_channel_number" in original_cells else original_cells.get("tv90_channel", "")
                if all(
                    raw_row[field] == (old_combined if field == "tv90_channel" else original_cells.get(field, ""))
                    for field in COLUMNS
                ):
                    matching_record = candidate
                    break
            if matching_record is None:
                matching_record = next(
                    (candidate for candidate in candidates if id(candidate) not in used_record_ids),
                    None,
                )
            if matching_record is not None:
                used_record_ids.add(id(matching_record))
                original = matching_record.get("original", {})
                if not isinstance(original, dict):
                    original = {}
                video = dict(original)
                original_cells = matching_record.get("original_cells", {})
    
                # Only overwrite values that changed in the TSV. Untouched cells
                # retain their exact original JSON types, missing-vs-null status,
                # and string contents.
                old_combined = format_channel(original_cells.get("tv90_channel", ""), original_cells.get("tv90_channel_number", "")) if "tv90_channel_number" in original_cells else original_cells.get("tv90_channel", "")
                for field in COLUMNS:
                    old_value = old_combined if field == "tv90_channel" else original_cells.get(field, "")
                    if raw_row[field] != old_value:
                        if field == "tv90_channel":
                            continue  # Applied to the containing channel below.
                        parsed = parse_cell(field, raw_row[field], row_number)
                        if parsed is None:
                            video.pop(field, None)
                        else:
                            video[field] = parsed
            else:
                video = {}
                for field in COLUMNS:
                    raw = raw_row[field]
                    # Leave blank cells absent for a newly created row.
                    if raw == "":
                        continue
                    if field == "tv90_channel":
                        continue  # Combined channel belongs to the parent JSON object.
                    video[field] = parse_cell(field, raw, row_number)
    
            # For an unchanged video, keep its original channel assignment. If the
            # TV90 channel columns changed, move it to the matching/new channel.
            if matching_record is not None:
                old_cells = matching_record.get("original_cells", {})
                old_combined = format_channel(old_cells.get("tv90_channel", ""), old_cells.get("tv90_channel_number", "")) if "tv90_channel_number" in old_cells else old_cells.get("tv90_channel", "")
                channel_fields_unchanged = raw_row["tv90_channel"] == old_combined
            else:
                channel_fields_unchanged = False
    
            if channel_fields_unchanged and matching_record is not None:
                channel_index = matching_record.get("channel_index")
                if not isinstance(channel_index, int) or not (0 <= channel_index < len(output_channels)):
                    channel_index = None
            else:
                channel_index = None
    
            if channel_index is None:
                canal, numero = parse_channel(raw_row["tv90_channel"])
                if not canal:
                    canal, numero = "UNKNOWN", None
                key = channel_key(canal, numero)
                channel_index = channel_index_by_key.get(key)
                if channel_index is None:
                    channel_index = new_channel_indices.get(key)
                if channel_index is None:
                    channel = {
                        "canal": canal,
                        "numero": numero,
                        "videos": [],
                    }
                    channel_index = len(output_channels)
                    output_channels.append(channel)
                    new_channel_indices[key] = channel_index
                    channel_index_by_key.setdefault(key, channel_index)
    
            # Keep the per-video duplicate channel metadata coherent with the
            # parent channel. Older TV90 JSONs carry these two fields on every row.
            selected_channel = output_channels[channel_index]
            if "tv90_channel" in video or not sidecar:
                video["tv90_channel"] = selected_channel.get("canal", "")
            if "tv90_channel_number" in video or not sidecar:
                video["tv90_channel_number"] = selected_channel.get("numero")
    
            selected_channel.setdefault("videos", []).append(video)
            output_video_count += 1
        except ValueError as exc:
            print(f"WARNING: skipping TSV row {row_number}: {exc}", file=sys.stderr)
            skipped_rows += 1
            continue

    root["channels"] = output_channels

    # A headerless TSV may be a standalone export without a sidecar. Preserve
    # hidden-channel metadata from an existing destination JSON when available;
    # otherwise report the loss explicitly rather than inventing it.
    if not sidecar:
        root.setdefault("source", f"TV90 TSV conversion: {input_path.name}")
        if output_path.is_file():
            try:
                previous = load_json(output_path)
                if "hidden_channels" in previous:
                    root["hidden_channels"] = previous["hidden_channels"]
            except (OSError, ValueError, json.JSONDecodeError):
                pass

    unique_ids = {
        video.get("id")
        for channel in output_channels
        for video in channel.get("videos", [])
        if video.get("id") not in (None, "")
    }
    if sidecar:
        # Preserve the source root's exact schema on a sidecar-backed round-trip.
        if "total_videos" in root:
            root["total_videos"] = output_video_count
        if "unique_video_ids" in root:
            root["unique_video_ids"] = len(unique_ids)
    else:
        root["total_videos"] = output_video_count
        root["unique_video_ids"] = len(unique_ids)
    metadata_lookup = root.get("metadata_lookup")
    if isinstance(metadata_lookup, dict) and "video_entries_kept" in metadata_lookup:
        metadata_lookup["video_entries_kept"] = output_video_count

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(root, handle, ensure_ascii=False, indent=2)
        handle.write("\n")

    if js_output_path is not None:
        _write_javascript_bundle(output_path, js_output_path)

    channel_count = len(output_channels)
    print(f"Converted TSV -> JSON: {input_path} -> {output_path}")
    print(f"Channels: {channel_count} | Videos: {output_video_count} | Unique IDs: {len(unique_ids)}")
    print(f"Skipped blank lines: {blank_count} | Repeated header rows: {repeated_header_count} | Skipped unparseable rows: {skipped_rows}")
    if js_output_path is not None:
        print(f"Offline JavaScript bundle: {js_output_path}")
    if sidecar:
        print(f"Used preservation sidecar: {meta_path}")
    else:
        print(f"WARNING: no preservation sidecar found; reconstructed the {len(input_columns)} TSV columns.")
        print("Descriptions and source-only metadata omitted from this TSV cannot be recovered.")


def prompt_conversion() -> str:
    """Ask which direction to convert when no subcommand was supplied."""
    print("\nTV90 converter")
    print("What are you converting?\n")
    print("  1. JSON -> TSV")
    print("  2. TSV  -> JSON")
    print("  0. Exit")

    while True:
        choice = input("\nSelect 1 or 2: ").strip().lower()
        if choice in {"1", "json", "json-to-tsv", "json to tsv"}:
            return "json-to-tsv"
        if choice in {"2", "tsv", "tsv-to-json", "tsv to json"}:
            return "tsv-to-json"
        if choice in {"0", "q", "quit", "exit"}:
            raise SystemExit(0)
        print("Please enter 1 (JSON -> TSV), 2 (TSV -> JSON), or 0 to exit.")


def prompt_path(prompt: str) -> Path:
    """Read a path from the console, allowing quoted Windows paths."""
    while True:
        value = input(prompt).strip()
        # Users commonly paste Windows paths with surrounding double quotes.
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        if not value:
            print("A file path is required.")
            continue
        path = Path(value).expanduser()
        if path.is_file():
            return path
        print(f"File not found: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Convert TV90's nested JSON <-> the reversible 16-column TSV format."
    )
    subparsers = parser.add_subparsers(dest="command")

    json_to_tsv_parser = subparsers.add_parser("json-to-tsv")
    json_to_tsv_parser.add_argument("input", nargs="?", type=Path, help="Input .json file")
    json_to_tsv_parser.add_argument("output", nargs="?", type=Path, help="Output .tsv file (optional)")

    tsv_to_json_parser = subparsers.add_parser("tsv-to-json")
    tsv_to_json_parser.add_argument("input", nargs="?", type=Path, help="Input .tsv file")
    tsv_to_json_parser.add_argument("output", nargs="?", type=Path, help="Output .json file (optional)")
    tsv_to_json_parser.add_argument(
        "--js-output", type=Path, default=None,
        help="JavaScript bundle path (default: same basename as the JSON, .js extension).",
    )
    tsv_to_json_parser.add_argument(
        "--no-js", action="store_true",
        help="Do not generate the offline JavaScript data bundle.",
    )

    args = parser.parse_args()

    # No command: run the menu. A command without an input also prompts for
    # the missing file rather than failing with an argparse usage error.
    input_argument = getattr(args, "input", None)
    output_argument = getattr(args, "output", None)
    interactive = args.command is None or input_argument is None
    command = args.command or prompt_conversion()

    input_path = input_argument
    if input_path is None:
        expected_ext = ".json" if command == "json-to-tsv" else ".tsv"
        input_path = prompt_path(f"Path to the input {expected_ext} file: ")
    elif not input_path.is_file():
        if interactive:
            print(f"File not found: {input_path}")
            input_path = prompt_path(f"Path to the input file: ")
        else:
            parser.error(f"Input file does not exist: {input_path}")

    target_ext = ".tsv" if command == "json-to-tsv" else ".json"
    default_output = input_path.with_suffix(target_ext)
    output_path = output_argument

    if output_path is None and interactive:
        entered_output = input(
            f"Output file [{default_output}] (press Enter to use default): "
        ).strip()
        if entered_output:
            if len(entered_output) >= 2 and entered_output[0] == entered_output[-1] and entered_output[0] in {"'", '"'}:
                entered_output = entered_output[1:-1]
            output_path = Path(entered_output).expanduser()

    output_path = output_path or default_output

    if command == "json-to-tsv":
        json_to_tsv(input_path, output_path)
    else:
        if getattr(args, "no_js", False):
            js_output_path = None
        else:
            js_output_path = getattr(args, "js_output", None) or output_path.with_suffix(".js")
        tsv_to_json(input_path, output_path, js_output_path)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
