#!/usr/bin/env python3
"""Release gate for the Android packages Google Play receives.

Checks the built APK/AAB for the Play requirements that a successful Gradle
build does not prove on its own:
  * target SDK level,
  * no legacy storage permissions, and the permissions the features need,
  * 16 KB page-size compatible native libraries (ELF LOAD alignment),
  * an AAB that contains every ABI the app ships.
"""
import argparse
import re
import struct
import subprocess
import sys
import zipfile

REQUIRED_ABIS = {"arm64-v8a", "armeabi-v7a", "x86", "x86_64"}
FORBIDDEN_PERMISSIONS = {
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.SYSTEM_ALERT_WINDOW",
}
REQUIRED_PERMISSIONS = {"android.permission.RECORD_AUDIO", "android.permission.CAMERA"}
PAGE_SIZE = 16 * 1024


def load_alignments(data: bytes) -> list[int]:
    """Returns p_align of every PT_LOAD segment of an ELF shared object."""
    if data[:4] != b"\x7fELF":
        raise ValueError("not an ELF file")
    is64 = data[4] == 2
    endian = "<" if data[5] == 1 else ">"
    if is64:
        phoff, = struct.unpack_from(endian + "Q", data, 0x20)
        phentsize, phnum = struct.unpack_from(endian + "HH", data, 0x36)
    else:
        phoff, = struct.unpack_from(endian + "I", data, 0x1C)
        phentsize, phnum = struct.unpack_from(endian + "HH", data, 0x2A)
    aligns = []
    for index in range(phnum):
        offset = phoff + index * phentsize
        p_type, = struct.unpack_from(endian + "I", data, offset)
        if p_type != 1:
            continue
        if is64:
            p_align, = struct.unpack_from(endian + "Q", data, offset + 0x30)
        else:
            p_align, = struct.unpack_from(endian + "I", data, offset + 0x1C)
        aligns.append(p_align)
    return aligns


def check_native_libs(archive_path: str, prefix: str) -> tuple[set[str], list[str]]:
    errors, abis = [], set()
    pattern = re.compile(rf"^{re.escape(prefix)}lib/([^/]+)/[^/]+\.so$")
    with zipfile.ZipFile(archive_path) as archive:
        for name in archive.namelist():
            match = pattern.match(name)
            if not match:
                continue
            abi = match.group(1)
            abis.add(abi)
            # 32-bit ABIs never run with 16 KB pages; Play only checks 64-bit.
            if abi not in {"arm64-v8a", "x86_64"}:
                continue
            aligns = load_alignments(archive.read(name))
            if not aligns or min(aligns) < PAGE_SIZE:
                errors.append(f"{name}: LOAD alignment {min(aligns, default=0)} < {PAGE_SIZE}")
    return abis, errors


def check_manifest(apk: str, aapt2: str, target_sdk: int) -> list[str]:
    badging = subprocess.run([aapt2, "dump", "badging", apk], check=True, capture_output=True, text=True).stdout
    errors = []
    target = re.search(r"targetSdkVersion:'(\d+)'", badging)
    if not target or int(target.group(1)) < target_sdk:
        errors.append(f"targetSdkVersion is {target.group(1) if target else 'missing'}, Play requires {target_sdk}")
    permissions = set(re.findall(r"uses-permission: name='([^']+)'", badging))
    for permission in sorted(FORBIDDEN_PERMISSIONS & permissions):
        errors.append(f"forbidden permission declared: {permission}")
    for permission in sorted(REQUIRED_PERMISSIONS - permissions):
        errors.append(f"required permission missing: {permission}")
    if "application-debuggable" in badging:
        errors.append("release APK is debuggable")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--aab", required=True)
    parser.add_argument("--aapt2", required=True)
    parser.add_argument("--target-sdk", type=int, required=True)
    args = parser.parse_args()

    errors = check_manifest(args.apk, args.aapt2, args.target_sdk)
    apk_abis, apk_errors = check_native_libs(args.apk, "")
    aab_abis, aab_errors = check_native_libs(args.aab, "base/")
    errors += apk_errors + aab_errors
    for label, abis in (("APK", apk_abis), ("AAB", aab_abis)):
        missing = REQUIRED_ABIS - abis
        if missing:
            errors.append(f"{label} is missing ABIs: {', '.join(sorted(missing))}")

    if errors:
        print("Android release verification failed:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    print(f"Android release verified: target SDK >= {args.target_sdk}, ABIs {sorted(aab_abis)}, 16 KB aligned.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
