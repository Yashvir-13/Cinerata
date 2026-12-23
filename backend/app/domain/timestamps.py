"""Helpers for converting between millisecond offsets and display timestamps."""

import re

# Matches either MM:SS (e.g. "02:14") or H:MM:SS (e.g. "1:02:05"),
# keeping seconds strictly between 00 and 59.
_TIMESTAMP_RE = re.compile(r"^(?:(\d+):)?(\d{1,2}):([0-5]\d)$")


def ms_to_mmss(ms: int) -> str:
    """Format non-negative milliseconds as MM:SS or H:MM:SS."""
    # Check `bool` explicitly because in Python `bool` is a subclass of `int` (True == 1).
    if isinstance(ms, bool) or ms < 0:
        raise ValueError("Timestamp milliseconds must be a non-negative integer.")

    total_seconds = ms // 1000
    hours, rem = divmod(total_seconds, 3600)
    minutes, seconds = divmod(rem, 60)

    if hours > 0:
        return f"{hours}:{minutes:02d}:{seconds:02d}"
    return f"{minutes:02d}:{seconds:02d}"


def mmss_to_ms(value: str) -> int:
    """Parse MM:SS or H:MM:SS into non-negative milliseconds."""
    text = value.strip()
    match = _TIMESTAMP_RE.fullmatch(text)
    if not match:
        raise ValueError(f"Invalid timestamp format: {value!r}. Expected MM:SS or H:MM:SS.")

    hours_str, minutes_str, seconds_str = match.groups()
    hours = int(hours_str) if hours_str is not None else 0
    minutes = int(minutes_str)
    seconds = int(seconds_str)

    # When hours are present, minutes cannot be 60+ (e.g. reject "1:75:00").
    if hours_str is not None and minutes >= 60:
        raise ValueError(f"Invalid minutes in timestamp: {value!r}.")

    return (hours * 3600 + minutes * 60 + seconds) * 1000
