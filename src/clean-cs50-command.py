"""Offline, fail-closed staging for the two official CS50 commands.

The bundled manifest records Harvard's exact required files for check50 and
submit50. Other data is never copied. Unknown entries stop staging; standard
local-only practice artifacts stay untouched. Never inspect file contents for
classification, and never print arbitrary paths or exceptions.
"""
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile

MANIFEST = Path(__file__).resolve().parent.parent / "content" / "submission-manifest.json"


class Hold(Exception):
    pass


def load_plan(slug):
    with MANIFEST.open(encoding="utf-8") as file:
        manifest = json.load(file)["problems"]
    if slug not in manifest:
        raise Hold("This problem has no reviewed file manifest. Ask your teacher.")
    plan = manifest[slug]
    required, local = plan["required"], plan["local_only"]
    names = required + local
    if (not required or len(names) != len(set(names))
            or not all(re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9]+", item) for item in names)):
        raise Hold("The reviewed file manifest is invalid. Ask your teacher.")
    return required, local


def stage(directory_fd, target, required, local):
    missing = set(required)
    unexpected = 0
    unsafe = 0
    for name in os.listdir(directory_fd):
        info = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
        # Never follow symlinks, even for omitted local-only files. A known
        # cache directory may be ignored without walking it.
        if name == "__pycache__" and stat.S_ISDIR(info.st_mode):
            continue
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            unsafe += 1
            continue
        if name in required:
            missing.discard(name)
        elif (name in local or name in ("README.md", "LEARNING_JOURNAL.md")
              or re.fullmatch(r"README\.backup-[0-9]+\.md", name)):
            continue
        else:
            unexpected += 1

    print("Reviewed required file manifest: " + ", ".join(required), flush=True)
    if local:
        print("Known local practice files stay in your original folder; they are not sent.", flush=True)
    if missing:
        raise Hold("Missing required file(s): " + ", ".join(sorted(missing))
                   + ". Add them in Explorer, then retry.")
    if unsafe or unexpected:
        raise Hold(f"Stopped: {unsafe} unsafe and {unexpected} unexpected top-level item(s). "
                   "Compare your assignment folder in Explorer with the required manifest. "
                   "Ask your teacher which items to move into a separate private practice folder; "
                   "do not delete your work. CS50 was not run.")
    for name in required:
        # Descriptor-relative reads prevent symlink substitution and do not
        # traverse any user-selected paths. Nonblocking avoids FIFO races.
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory_fd)
        with os.fdopen(fd, "rb") as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                raise Hold("A required file changed or is unsafe. CS50 was not run. Ask your teacher.")
            with (target / name).open("xb") as dest:
                shutil.copyfileobj(source, dest)


def main(argv):
    if len(argv) != 2 or argv[0] not in ("check50", "submit50"):
        raise Hold("Usage: clean-cs50-command.sh check50|submit50 official-problem-path")
    tool, slug = argv
    required, local = load_plan(slug)
    # CS50 Codespaces is POSIX/Linux. Refuse ambiguous path aliases; the
    # terminal opened by the extension is the exact named assignment folder.
    expected_folder = ("test_" + slug.rsplit("/", 1)[1]
                       if "/tests/" in slug else slug.rsplit("/", 1)[1])
    cwd = os.getcwd()
    pwd = os.environ.get("PWD", cwd)
    if os.path.realpath(pwd) != pwd or pwd != cwd or Path(cwd).name != expected_folder:
        raise Hold("Open the selected assignment's own folder in Explorer (not a linked folder), then retry.")
    directory_fd = os.open(".", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        with tempfile.TemporaryDirectory(prefix="gci-cs50-", dir="/tmp") as scratch:
            target = Path(scratch) / "submission"
            target.mkdir(mode=0o700)
            stage(directory_fd, target, required, local)
            print("Running " + tool + " from an isolated copy of the listed files.", flush=True)
            print("Review the list CS50 displays before confirming a submission. Your original folder is unchanged.", flush=True)
            return subprocess.run([tool, slug], cwd=target, check=False).returncode
    finally:
        os.close(directory_fd)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Hold as error:
        print(str(error), file=sys.stderr)
        sys.exit(2)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        print("The safe staging step or official command could not complete. "
              "Your original files are unchanged. Ask your teacher before retrying.", file=sys.stderr)
        sys.exit(2)
