# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge to mAgent core (https://github.com/mmilde-tech/magent)

__version__ = "0.1.0"

def _enable_core_legacy_imports() -> None:
    """mAgent core 0.3+ lives in the ``magent`` package; map the old ``core``/``config`` names onto it.

    The bridge still imports ``core.*``, ``config`` … (migration to ``magent.*`` is step 2). With core < 0.3
    there is no ``magent`` package and the old names import directly.
    """
    try:
        from magent import _legacy_imports
    except ImportError:
        return
    _legacy_imports.install(warn=False)


_enable_core_legacy_imports()
