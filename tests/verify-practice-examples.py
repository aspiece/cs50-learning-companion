"""Run the bundled practice examples in isolated directories; never run student code."""
import json
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile


# Reproduce the input echo shown by an interactive terminal while using the
# same example code and supplied values. EOF is deliberately represented by
# [Ctrl+D], a key gesture rather than literal input.
ECHO_INPUT = """
import builtins, json, runpy, sys
samples = iter(json.loads(sys.argv[1]))
filename = sys.argv[2]
sys.argv = sys.argv[2:]
def read(prompt=''):
    print(prompt, end='')
    try:
        value = next(samples)
    except StopIteration:
        print('[Ctrl+D]')
        raise EOFError
    print(value)
    return value
builtins.input = read
runpy.run_path(filename, run_name='__main__')
"""


def main():
    catalog = Path(__file__).resolve().parents[1] / "content" / "practice-examples.json"
    examples = json.loads(catalog.read_text(encoding="utf-8"))
    assert len(examples) == 41
    files = set()
    for slug, item in examples.items():
        filename = item["file"]
        assert filename == f"{slug}_example.py", slug
        assert filename not in files, filename
        files.add(filename)
        assert sum(line.lstrip().startswith("# ") for line in item["code"].splitlines()) >= 2, slug
        words = shlex.split(item["run"])
        assert words[0] == "python", slug
        assert filename in words, slug
        is_pytest = slug.startswith("test_")
        if is_pytest:
            assert words == ["python", "-m", "pytest", "-q", filename], slug
        else:
            assert words[1] == filename, slug
        with tempfile.TemporaryDirectory(prefix="cs50-example-") as folder:
            Path(folder, filename).write_text(item["code"] + "\n", encoding="utf-8")
            supplied_input = item.get("input")
            result = subprocess.run(
                [sys.executable, *words[1:]], cwd=folder,
                input=None if supplied_input is None else supplied_input + "\n",
                text=True, encoding="utf-8", capture_output=True, timeout=30, check=False,
            )
            assert result.returncode == 0, f"{slug}: {result.stdout}\n{result.stderr}"
            if is_pytest:
                assert re.search(r"\b1 passed\b", result.stdout), (slug, result.stdout)
            else:
                assert result.stdout.rstrip("\n") == item["output"], (slug, result.stdout, item["output"])
            if supplied_input is not None:
                assert item.get("transcript"), slug
                echo = subprocess.run(
                    [sys.executable, "-c", ECHO_INPUT, json.dumps(supplied_input.split("\n")), *words[1:]],
                    cwd=folder, text=True, encoding="utf-8", capture_output=True, timeout=30, check=False,
                )
                assert echo.returncode == 0, (slug, echo.stdout, echo.stderr)
                assert echo.stdout.rstrip("\n") == item["transcript"], (slug, echo.stdout, item["transcript"])
                if item.get("eof"):
                    assert "[Ctrl+D]" in item["transcript"], slug
        print(f"PASS {filename}")
    print(f"{len(files)}/41 commented standalone examples passed; {sum('transcript' in e for e in examples.values())} interactive terminal transcripts verified")


if __name__ == "__main__":
    main()
