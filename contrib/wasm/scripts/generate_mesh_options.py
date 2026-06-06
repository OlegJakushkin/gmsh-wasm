#!/usr/bin/env python3
"""Parse Mesh.* options from DefaultOptions.h and emit JSON for the WASM demo UI."""

import json
import re
import sys
from pathlib import Path


def extract_array_body(text: str, name: str) -> str:
    patterns = {
        "MeshOptions_Number": (
            r"StringXNumber MeshOptions_Number\[\] = \{(.*?)\n\} ;\n\nStringXNumber SolverOptions_Number"
        ),
        "MeshOptions_Color": (
            r"StringXColor MeshOptions_Color\[\] = \{(.*?)\n\} ;\n\nStringXColor SolverOptions_Color"
        ),
        "MeshOptions_String": (
            r"StringXString MeshOptions_String\[\] = \{(.*?)\n\} ;\n\nStringXString SolverOptions_String"
        ),
    }
    pattern = patterns.get(name)
    if not pattern:
        raise SystemExit(f"No extractor registered for {name}")
    m = re.search(pattern, text, re.DOTALL)
    if not m:
        raise SystemExit(f"Could not find {name} in input file")
    return m.group(1)


def split_top_level_entries(block: str):
    entries = []
    i = 0
    n = len(block)
    while i < n:
        while i < n and block[i] not in "{}":
            i += 1
        if i >= n or block[i] != "{":
            break
        start = i
        depth = 0
        in_string = False
        escape = False
        while i < n:
            ch = block[i]
            if in_string:
                if escape:
                    escape = False
                elif ch == "\\":
                    escape = True
                elif ch == '"':
                    in_string = False
            else:
                if ch == '"':
                    in_string = True
                elif ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0:
                        entries.append(block[start : i + 1])
                        i += 1
                        break
            i += 1
    return entries


def normalize_c_strings(s: str) -> str:
    while True:
        merged = re.sub(
            r'"((?:[^"\\]|\\.)*)"\s*\n?\s*"((?:[^"\\]|\\.)*)"',
            r'"\1\2"',
            s,
        )
        if merged == s:
            return s
        s = merged


def strip_cpp_directives(block: str) -> str:
    lines = block.splitlines()
    out = []
    skip = False
    for line in lines:
        trimmed = line.strip()
        if trimmed.startswith("#if"):
            skip = True
            continue
        if trimmed.startswith("#else"):
            skip = False
            continue
        if trimmed.startswith("#endif"):
            skip = False
            continue
        if not skip:
            out.append(line)
    return "\n".join(out)


def parse_number_options(text: str):
    block = strip_cpp_directives(extract_array_body(text, "MeshOptions_Number"))
    options = []
    for entry in split_top_level_entries(block):
        entry = normalize_c_strings(entry)
        m = re.match(
            r'\{\s*([^,]+),\s*"([^"]+)"\s*,\s*[^,]+,\s*([^,]+)\s*,\s*"((?:[^"\\]|\\.)*)"\s*\}',
            entry,
            re.DOTALL,
        )
        if not m:
            continue
        flags, name, default, description = m.groups()
        options.append(make_option("number", name, default.strip(), description, flags))
    return options


def parse_color_options(text: str):
    block = extract_array_body(text, "MeshOptions_Color")
    options = []
    for entry in split_top_level_entries(block):
        entry = normalize_c_strings(entry)
        m = re.match(
            r'\{\s*([^,]+),\s*"([^"]+)"\s*,\s*[^,]+,\s*'
            r'(?:\{(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\}|(\w+))',
            entry,
            re.DOTALL,
        )
        if not m:
            continue
        flags, name, r, g, b, a, macro = m.groups()
        desc_m = re.search(r'"((?:[^"\\]|\\.)*)"\s*\}\s*$', entry)
        description = desc_m.group(1) if desc_m else ""
        if r is not None:
            default = {"r": int(r), "g": int(g), "b": int(b), "a": int(a)}
        else:
            default = {"r": 128, "g": 128, "b": 128, "a": 255, "macro": macro}
        options.append(make_option("color", name, default, description, flags))
    return options


def parse_string_options(text: str):
    block = extract_array_body(text, "MeshOptions_String")
    options = []
    for entry in split_top_level_entries(block):
        m = re.match(
            r'\{\s*([^,]+),\s*"([^"]+)"\s*,\s*[^,]+,\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\}',
            entry,
            re.DOTALL,
        )
        if not m:
            continue
        flags, name, default, description = m.groups()
        options.append(make_option("string", name, default, description, flags))
    return options


def make_option(opt_type, name, default, description, flags):
    deprecated = "D" in flags or "[Deprecated]" in description
    readonly = "read-only" in description.lower() or (
        "F" in flags and "O" not in flags and opt_type == "number"
    )
    category = categorize(name, description)
    full_name = f"Mesh.{name}"
    if opt_type == "color":
        full_name = f"Mesh.Color.{name}"

    default_value = default
    if opt_type == "number":
        default_value = parse_number_default(default, _DEFINES)

    return {
        "name": name,
        "fullName": full_name,
        "type": opt_type,
        "default": default_value,
        "description": description.replace("\\n", " ").strip(),
        "deprecated": deprecated,
        "readonly": readonly,
        "category": category,
    }


def load_defines(defines_path: Path):
    defines = {}
    if not defines_path.is_file():
        return defines
    for line in defines_path.read_text(encoding="utf-8", errors="replace").splitlines():
        m = re.match(r"#define\s+(\w+)\s+(.+?)\s*(?://.*)?$", line)
        if not m:
            continue
        defines[m.group(1)] = m.group(2).strip()
    return defines


def resolve_define(raw: str, defines: dict):
    token = raw.strip()
    if token in defines:
        resolved = defines[token]
        if resolved == token:
            return token
        return resolve_define(resolved, defines)
    return token


def eval_numeric_expr(raw: str):
    if not re.fullmatch(r"[\d.eE+\-*/(). ]+", raw):
        return None
    try:
        value = eval(raw, {"__builtins__": {}}, {})  # noqa: S307
    except (SyntaxError, TypeError, ZeroDivisionError):
        return None
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def parse_number_default(raw: str, defines: dict | None = None):
    raw = raw.strip()
    defines = defines or {}

    if raw in defines:
        resolved = resolve_define(raw, defines)
        if resolved != raw:
            return parse_number_default(resolved, defines)

    numeric = eval_numeric_expr(raw)
    if numeric is not None:
        return numeric

    if re.match(r"^-?\d+$", raw):
        return int(raw)

    return raw


def categorize(name: str, description: str) -> str:
    key = name.lower()
    desc = description.lower()
    if "deprecated" in desc:
        return "deprecated"
    if "color" in key or "carousel" in key:
        return "colors"
    if any(k in key for k in ("algorithm", "recomb", "subdivision", "elementorder", "highorder")):
        return "algorithm"
    if any(k in key for k in ("meshsize", "lc", "size", "characteristic", "aniso", "compound")):
        return "size"
    if any(k in key for k in ("optimize", "quality", "smooth", "untangle", "swap", "angle")):
        return "quality"
    if any(k in key for k in ("partition", "metis", "ghost")):
        return "partition"
    if any(k in key for k in ("save", "format", "binary", "msh", "export", "import", "bdf", "cgns", "rad", "stl", "vtk")):
        return "export"
    if any(k in key for k in ("nodes", "lines", "triangles", "surface", "volume", "clip", "light", "display", "width", "pointsize")):
        return "display"
    return "other"


_DEFINES = {}


def main():
    if len(sys.argv) != 3:
        print(f"Usage: {sys.argv[0]} DefaultOptions.h mesh_options.json", file=sys.stderr)
        sys.exit(1)

    src_path = Path(sys.argv[1])
    global _DEFINES
    _DEFINES = load_defines(src_path.parent / "GmshDefines.h")

    src = src_path.read_text(encoding="utf-8", errors="replace")
    options = []
    options.extend(parse_number_options(src))
    options.extend(parse_color_options(src))
    options.extend(parse_string_options(src))
    options.sort(key=lambda o: o["fullName"].lower())

    out = {
        "version": 1,
        "count": len(options),
        "options": options,
    }
    out_path = Path(sys.argv[2])
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"Wrote {len(options)} Mesh.* options to {sys.argv[2]}")


if __name__ == "__main__":
    main()
