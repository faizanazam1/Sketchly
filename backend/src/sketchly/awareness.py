"""Minimal y-protocols awareness codec, enough for the server's presence bookkeeping.

The server relays awareness frames unchanged. It only needs to know which client IDs a
connection announced (to mark them removed when the connection closes) and the latest
entry per client ID (to replay to a new connection).

Wire format (lib0 encoding, as used by y-protocols 1.0.7):
- frame: varuint message type (1 = awareness), varuint8array update
- update: varuint count, then per client: varuint clientID, varuint clock, varstring state JSON
"""

from collections.abc import Iterable
from dataclasses import dataclass

AWARENESS_MESSAGE_TYPE = 1
NULL_STATE = "null"


@dataclass(frozen=True)
class AwarenessEntry:
    client_id: int
    clock: int
    state: str
    raw: bytes


class _Reader:
    def __init__(self, data: bytes) -> None:
        self._data = data
        self._pos = 0

    def varuint(self) -> int:
        result = 0
        shift = 0
        while True:
            if self._pos >= len(self._data):
                raise ValueError("truncated varuint")
            byte = self._data[self._pos]
            self._pos += 1
            result |= (byte & 0x7F) << shift
            if byte < 0x80:
                return result
            shift += 7
            if shift > 63:
                raise ValueError("varuint too long")

    def bytes(self, length: int) -> bytes:
        end = self._pos + length
        if end > len(self._data):
            raise ValueError("truncated bytes")
        chunk = self._data[self._pos : end]
        self._pos = end
        return chunk

    @property
    def position(self) -> int:
        return self._pos

    def at_end(self) -> bool:
        return self._pos == len(self._data)


def _varuint(value: int) -> bytes:
    out = bytearray()
    while value > 0x7F:
        out.append(0x80 | (value & 0x7F))
        value >>= 7
    out.append(value)
    return bytes(out)


def _varstring(text: str) -> bytes:
    encoded = text.encode("utf-8")
    return _varuint(len(encoded)) + encoded


def update_from_frame(frame: bytes) -> bytes:
    """Return the awareness update inside a binary frame. Raises ValueError if malformed."""
    reader = _Reader(frame)
    if reader.varuint() != AWARENESS_MESSAGE_TYPE:
        raise ValueError("not an awareness frame")
    update = reader.bytes(reader.varuint())
    if not reader.at_end():
        raise ValueError("trailing bytes after awareness update")
    return update


def frame_from_update(update: bytes) -> bytes:
    """Wrap an awareness update in a binary awareness frame."""
    return _varuint(AWARENESS_MESSAGE_TYPE) + _varuint(len(update)) + update


def decode_update(update: bytes) -> list[AwarenessEntry]:
    """Decode the entries of an awareness update. Raises ValueError if malformed."""
    reader = _Reader(update)
    count = reader.varuint()
    entries: list[AwarenessEntry] = []
    for _ in range(count):
        start = reader.position  # the raw entry bytes are kept for replay
        client_id = reader.varuint()
        clock = reader.varuint()
        state_length = reader.varuint()
        state = reader.bytes(state_length).decode("utf-8")
        raw = update[start : reader.position]
        entries.append(AwarenessEntry(client_id=client_id, clock=clock, state=state, raw=raw))
    if not reader.at_end():
        raise ValueError("trailing bytes after awareness entries")
    return entries


def encode_entries(raw_entries: Iterable[bytes]) -> bytes:
    """Build an awareness update from already-encoded entries."""
    items = list(raw_entries)
    return _varuint(len(items)) + b"".join(items)


def encode_removal(client_id: int, clock: int) -> bytes:
    """One encoded entry that marks a client as removed (null state)."""
    return _varuint(client_id) + _varuint(clock) + _varstring(NULL_STATE)
