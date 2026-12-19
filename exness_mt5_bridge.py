#!/usr/bin/env python3
"""
Exness MetaTrader 5 Ultra-Low-Latency WebSocket & HTTP Bridge for AB Bot by Abubakar
===================================================================================
Connects to a locally running Exness MetaTrader 5 terminal on Windows/Wine and:
  1. Streams real-time Bid/Ask ticks (exact Exness symbols like XAUUSDm, EURUSDm, BTCUSDm)
     over WebSocket (default: ws://0.0.0.0:8765).
  2. Optionally pushes tick & OHLC batches directly to AB Bot server (/api/market/exness-bridge)
     for immediate Server-Sent Events (SSE) broadcast to all connected mobile/desktop clients.
  3. Responds to on-demand candle history requests: {"action": "candles", "symbol": "XAUUSDm", "timeframe": "20m", "count": 120}.

Install requirements:
  pip install MetaTrader5 websockets aiohttp

Usage (local PC with Exness MT5 open & Algo Trading enabled):
  python exness_mt5_bridge.py --ws-port 8765 --push-url http://localhost:3000/api/market/exness-bridge
  # With optional shared secret token:
  set EXNESS_BRIDGE_TOKEN=your_secret_token
  python exness_mt5_bridge.py --push-url https://your-deployed-app.com/api/market/exness-bridge
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from typing import Any, Dict, List, Set

try:
    import MetaTrader5 as mt5
except ImportError:
    print("ERROR: MetaTrader5 package not installed. Run: pip install MetaTrader5", file=sys.stderr)
    sys.exit(1)

try:
    import websockets
    from websockets.server import WebSocketServerProtocol
except ImportError:
    print("ERROR: websockets package not installed. Run: pip install websockets", file=sys.stderr)
    sys.exit(1)

try:
    import aiohttp
except ImportError:
    aiohttp = None  # optional if only using WebSocket server


DEFAULT_SYMBOLS = [
    "XAUUSDm",
    "XAGUSDm",
    "BTCUSDm",
    "ETHUSDm",
    "EURUSDm",
    "GBPUSDm",
    "USDJPYm",
    "AUDUSDm",
    "NZDUSDm",
    "USDCADm",
    "USDCHFm",
    "EURJPYm",
    "GBPJPYm",
    "USOILm",
    "UKOILm",
    "US30m",
    "USTECm",
]

TF_MAP = {
    "1m": mt5.TIMEFRAME_M1,
    "2m": mt5.TIMEFRAME_M2,
    "5m": mt5.TIMEFRAME_M5,
    "15m": mt5.TIMEFRAME_M15,
    "20m": mt5.TIMEFRAME_M20,
    "1h": mt5.TIMEFRAME_H1,
    "4h": mt5.TIMEFRAME_H4,
    "1d": mt5.TIMEFRAME_D1,
}


def pip_size_for(symbol: str) -> float:
    s = symbol.upper()
    if "XAU" in s:
        return 0.10
    if "XAG" in s or "OIL" in s:
        return 0.01
    if "BTC" in s or "US30" in s or "USTEC" in s or "NAS" in s:
        return 1.0
    if "ETH" in s:
        return 0.10
    if "JPY" in s:
        return 0.01
    return 0.0001


def fetch_candles(symbol: str, tf_str: str, count: int = 120) -> List[Dict[str, Any]]:
    tf = TF_MAP.get(tf_str.lower(), mt5.TIMEFRAME_M5)
    rates = mt5.copy_rates_from_pos(symbol, tf, 0, min(max(count, 20), 300))
    if rates is None or len(rates) == 0:
        return []
    out: List[Dict[str, Any]] = []
    for r in rates:
        out.append(
            {
                "time": int(r["time"]),
                "open": float(r["open"]),
                "high": float(r["high"]),
                "low": float(r["low"]),
                "close": float(r["close"]),
                "volume": float(r["tick_volume"]),
            }
        )
    return out


class ExnessMt5Bridge:
    def __init__(
        self,
        symbols: List[str],
        poll_ms: int,
        push_url: str | None,
        token: str | None,
    ) -> None:
        self.symbols = symbols
        self.poll_sec = max(0.02, poll_ms / 1000.0)
        self.push_url = push_url
        self.token = token
        self.clients: Set[WebSocketServerProtocol] = set()
        self.last_tick_msc: Dict[str, int] = {}
        self.active_symbols: List[str] = []

    def connect_mt5(self) -> bool:
        if not mt5.initialize():
            print(f"[MT5] Initialize failed: {mt5.last_error()}", file=sys.stderr)
            return False
        info = mt5.terminal_info()
        print(f"[MT5] Connected: {info.name if info else 'Exness MT5'} (build {info.build if info else '?'})")
        self.active_symbols = []
        for sym in self.symbols:
            if mt5.symbol_select(sym, True):
                self.active_symbols.append(sym)
            else:
                # Try without trailing 'm' for Raw/Zero/Pro accounts
                alt = sym.rstrip("m")
                if mt5.symbol_select(alt, True):
                    self.active_symbols.append(alt)
        print(f"[MT5] Subscribed symbols ({len(self.active_symbols)}): {', '.join(self.active_symbols)}")
        return bool(self.active_symbols)

    async def handle_ws(self, ws: WebSocketServerProtocol) -> None:
        self.clients.add(ws)
        try:
            await ws.send(
                json.dumps(
                    {
                        "type": "hello",
                        "source": "EXNESS_MT5",
                        "symbols": self.active_symbols,
                        "ts": int(time.time() * 1000),
                    }
                )
            )
            async for raw in ws:
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                if msg.get("action") == "candles":
                    sym = str(msg.get("symbol", "")).strip()
                    tf = str(msg.get("timeframe", "5m")).lower()
                    count = int(msg.get("count", 120))
                    candles = fetch_candles(sym, tf, count)
                    await ws.send(
                        json.dumps(
                            {
                                "type": "candles",
                                "symbol": sym,
                                "timeframe": tf,
                                "candles": candles,
                            }
                        )
                    )
        finally:
            self.clients.discard(ws)

    async def broadcast_ws(self, payload: Dict[str, Any]) -> None:
        if not self.clients:
            return
        text = json.dumps(payload)
        dead: List[WebSocketServerProtocol] = []
        for client in self.clients:
            try:
                await client.send(text)
            except Exception:
                dead.append(client)
        for d in dead:
            self.clients.discard(d)

    async def stream_loop(self) -> None:
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"

        session = aiohttp.ClientSession() if (self.push_url and aiohttp is not None) else None
        last_candle_sync = 0.0

        try:
            while True:
                batch: List[Dict[str, Any]] = []
                now_ms = int(time.time() * 1000)

                for sym in self.active_symbols:
                    tick = mt5.symbol_info_tick(sym)
                    if tick is None or tick.bid <= 0 or tick.ask <= 0:
                        continue
                    msc = int(tick.time_msc)
                    if self.last_tick_msc.get(sym) == msc:
                        continue
                    self.last_tick_msc[sym] = msc
                    pip = pip_size_for(sym)
                    spread = round(max(0.0, tick.ask - tick.bid), 6)
                    item = {
                        "type": "tick",
                        "source": "EXNESS_MT5",
                        "exnessSymbol": sym,
                        "bid": float(tick.bid),
                        "ask": float(tick.ask),
                        "mid": (float(tick.bid) + float(tick.ask)) / 2.0,
                        "spread": spread,
                        "spreadPips": round(spread / pip, 2),
                        "timeMs": msc if msc > 1_000_000_000_000 else now_ms,
                    }
                    batch.append(item)
                    await self.broadcast_ws(item)

                # Push tick batch + periodic exact candles (1m/5m/15m/20m/1d) to AB Bot backend
                if session and self.push_url and batch:
                    try:
                        async with session.post(
                            self.push_url,
                            json={"ticks": batch},
                            headers=headers,
                            timeout=aiohttp.ClientTimeout(total=1.2),
                        ) as _resp:
                            pass
                    except Exception:
                        pass

                now_sec = time.monotonic()
                if session and self.push_url and (now_sec - last_candle_sync >= 4.0):
                    last_candle_sync = now_sec
                    for sym in self.active_symbols[:6]:
                        for tf_str in ("1m", "5m", "20m"):
                            bars = fetch_candles(sym, tf_str, 80)
                            if bars:
                                try:
                                    async with session.post(
                                        self.push_url,
                                        json={
                                            "candles": {
                                                "symbol": sym,
                                                "interval": tf_str,
                                                "bars": bars,
                                            }
                                        },
                                        headers=headers,
                                        timeout=aiohttp.ClientTimeout(total=1.8),
                                    ) as _resp:
                                        pass
                                except Exception:
                                    pass

                await asyncio.sleep(self.poll_sec)
        finally:
            if session:
                await session.close()


async def main() -> None:
    parser = argparse.ArgumentParser(description="Exness MT5 Ultra-Low-Latency Bridge for AB Bot")
    parser.add_argument("--ws-host", default="0.0.0.0")
    parser.add_argument("--ws-port", type=int, default=8765)
    parser.add_argument("--poll-ms", type=int, default=40, help="Tick polling interval in ms (default: 40ms)")
    parser.add_argument("--push-url", default=os.getenv("ABBOT_BRIDGE_PUSH_URL", ""))
    parser.add_argument("--symbols", default=",".join(DEFAULT_SYMBOLS))
    args = parser.parse_args()

    symbols = [s.strip() for s in args.symbols.split(",") if s.strip()]
    token = os.getenv("EXNESS_BRIDGE_TOKEN") or None
    bridge = ExnessMt5Bridge(
        symbols=symbols,
        poll_ms=args.poll_ms,
        push_url=args.push_url.strip() or None,
        token=token,
    )

    if not bridge.connect_mt5():
        print("[MT5] Could not subscribe to any Exness symbols. Open MT5 and login first.", file=sys.stderr)
        sys.exit(2)

    print(f"[WS] Serving Exness live stream on ws://{args.ws_host}:{args.ws_port}")
    if bridge.push_url:
        print(f"[HTTP] Pushing ticks & candles to {bridge.push_url}")

    async with websockets.serve(bridge.handle_ws, args.ws_host, args.ws_port, ping_interval=15):
        await bridge.stream_loop()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[MT5] Bridge stopped cleanly.")
        mt5.shutdown()
