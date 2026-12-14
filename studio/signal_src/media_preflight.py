"""Cheap local disk guard before new speech or media production.

This measures free bytes only. Existing external build reservations and process
checks remain separate requirements; this module does not allocate a lease,
delete files, start a renderer or contact a provider.
"""
import datetime as dt
import shutil
from pathlib import Path

REQUIRED_FREE_BYTES = 15 * 2**30


class MediaHeadroomError(RuntimeError):
    def __init__(self, receipt):
        self.receipt = receipt
        super().__init__(
            f"headroom-floor-not-met: {receipt['free_gib']:.2f} GiB free; "
            f"new speech/rendering requires at least {receipt['required_free_gib']} GiB.")


def require_headroom(workspace):
    workspace = Path(workspace).resolve()
    free_bytes = shutil.disk_usage(workspace).free
    receipt = dict(schema_version=1, checked_at=dt.datetime.now(dt.timezone.utc).isoformat(),
                   workspace=str(workspace), free_bytes=free_bytes, free_gib=free_bytes / 2**30,
                   required_free_bytes=REQUIRED_FREE_BYTES, required_free_gib=15,
                   status='ready' if free_bytes >= REQUIRED_FREE_BYTES else 'blocked_disk_headroom',
                   external_reservation_checked=False,
                   scope='Volume free-space check only; existing external reservation/process gates still apply.')
    if free_bytes < REQUIRED_FREE_BYTES:
        raise MediaHeadroomError(receipt)
    return receipt
