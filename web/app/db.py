"""Tiny SQLite store for calls, transcript lines and hints."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS calls (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    language TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL,
    params TEXT NOT NULL,
    summary TEXT,
    error TEXT,
    created_at REAL NOT NULL,
    ended_at REAL
);
CREATE TABLE IF NOT EXISTS lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id TEXT NOT NULL REFERENCES calls(id),
    speaker TEXT NOT NULL,
    text TEXT NOT NULL,
    translation TEXT,
    ts REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS hints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id TEXT NOT NULL REFERENCES calls(id),
    target TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    ts REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS docs (
    id TEXT PRIMARY KEY,
    call_id TEXT,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    text TEXT NOT NULL,
    truncated INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS lines_call ON lines(call_id, id);
"""

ACTIVE = ("starting", "dialing", "live")


class DB:
    def __init__(self, path: str):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._conn.executescript(SCHEMA)
            cols = [r["name"] for r in self._conn.execute("PRAGMA table_info(hints)").fetchall()]
            if "files" not in cols:
                self._conn.execute("ALTER TABLE hints ADD COLUMN files TEXT")
                self._conn.commit()

    def _exec(self, sql: str, args: tuple = ()) -> sqlite3.Cursor:
        with self._lock:
            cur = self._conn.execute(sql, args)
            self._conn.commit()
            return cur

    def _all(self, sql: str, args: tuple = ()) -> list[dict]:
        with self._lock:
            return [dict(r) for r in self._conn.execute(sql, args).fetchall()]

    # calls
    def create_call(self, mode: str, language: str, title: str, params: dict) -> dict:
        call_id = uuid.uuid4().hex[:12]
        self._exec(
            "INSERT INTO calls (id, mode, language, title, status, params, created_at) "
            "VALUES (?, ?, ?, ?, 'starting', ?, ?)",
            (call_id, mode, language, title, json.dumps(params, ensure_ascii=False), time.time()),
        )
        return self.get_call(call_id)

    def get_call(self, call_id: str) -> dict | None:
        rows = self._all("SELECT * FROM calls WHERE id = ?", (call_id,))
        if not rows:
            return None
        row = rows[0]
        row["params"] = json.loads(row["params"])
        return row

    def list_calls(self, limit: int = 100) -> list[dict]:
        return self._all(
            "SELECT id, mode, language, title, status, created_at, ended_at "
            "FROM calls ORDER BY created_at DESC LIMIT ?",
            (limit,),
        )

    def set_status(self, call_id: str, status: str, error: str | None = None) -> None:
        if status in ("ended", "failed"):
            self._exec(
                "UPDATE calls SET status = ?, error = COALESCE(?, error), "
                "ended_at = COALESCE(ended_at, ?) WHERE id = ?",
                (status, error, time.time(), call_id),
            )
        else:
            self._exec("UPDATE calls SET status = ? WHERE id = ?", (status, call_id))

    def set_summary(self, call_id: str, summary: str) -> None:
        self._exec("UPDATE calls SET summary = ? WHERE id = ?", (summary, call_id))

    def delete_call(self, call_id: str) -> None:
        self._exec("DELETE FROM lines WHERE call_id = ?", (call_id,))
        self._exec("DELETE FROM hints WHERE call_id = ?", (call_id,))
        self._exec("DELETE FROM docs WHERE call_id = ?", (call_id,))
        self._exec("DELETE FROM calls WHERE id = ?", (call_id,))

    # lines
    def add_line(self, call_id: str, speaker: str, text: str) -> dict:
        ts = time.time()
        cur = self._exec(
            "INSERT INTO lines (call_id, speaker, text, ts) VALUES (?, ?, ?, ?)",
            (call_id, speaker, text, ts),
        )
        return {"id": cur.lastrowid, "call_id": call_id, "speaker": speaker,
                "text": text, "translation": None, "ts": ts}

    def set_translation(self, line_id: int, translation: str) -> None:
        self._exec("UPDATE lines SET translation = ? WHERE id = ?", (translation, line_id))

    def lines(self, call_id: str) -> list[dict]:
        return self._all("SELECT * FROM lines WHERE call_id = ? ORDER BY id", (call_id,))

    # hints
    def add_hint(self, call_id: str, target: str, kind: str, text: str, files: list[dict] | None = None) -> dict:
        ts = time.time()
        cur = self._exec(
            "INSERT INTO hints (call_id, target, kind, text, ts, files) VALUES (?, ?, ?, ?, ?, ?)",
            (call_id, target, kind, text, ts, json.dumps(files, ensure_ascii=False) if files else None),
        )
        h = {"id": cur.lastrowid, "call_id": call_id, "target": target,
             "kind": kind, "text": text, "ts": ts}
        if files:
            h["files"] = files
        return h

    def hints(self, call_id: str) -> list[dict]:
        rows = self._all("SELECT * FROM hints WHERE call_id = ? ORDER BY id", (call_id,))
        for r in rows:
            f = r.pop("files", None)
            if f:
                r["files"] = json.loads(f)
        return rows

    # documents attached to calls
    def add_doc(self, name: str, size: int, text: str, truncated: bool) -> dict:
        doc_id = uuid.uuid4().hex[:12]
        self._exec(
            "INSERT INTO docs (id, call_id, name, size, text, truncated, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?)",
            (doc_id, name, size, text, int(truncated), time.time()),
        )
        return {"id": doc_id, "name": name, "size": size, "chars": len(text), "truncated": truncated}

    def take_docs(self, doc_ids: list[str], call_id: str) -> list[dict]:
        """Docs by id, bound to the call; unknown ids are skipped."""
        out = []
        for doc_id in doc_ids[:10]:
            rows = self._all("SELECT * FROM docs WHERE id = ?", (doc_id,))
            if rows:
                self._exec("UPDATE docs SET call_id = ? WHERE id = ?", (call_id, doc_id))
                out.append(rows[0])
        return out
