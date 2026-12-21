#!/usr/bin/env python3
"""Whisper speech transcription helper service for TrimBin."""

import sys
import os
import json
import string
import argparse
import time
import threading
import ssl
import re

# Fix macOS and Windows SSL certificate verification failures when downloading Whisper models
# (caused by missing Python root certificates, corporate proxies, or antivirus SSL inspection)
try:
    import certifi
    ssl._create_default_https_context = lambda: ssl.create_default_context(cafile=certifi.where())
except Exception:
    pass

def enable_unverified_ssl():
    try:
        ssl._create_default_https_context = ssl._create_unverified_context
    except Exception:
        pass

# Platform-aware environment and path setup
if sys.platform == "win32":
    local_app_data = os.environ.get("LOCALAPPDATA", "")
    app_data = os.environ.get("APPDATA", "")
    program_files = os.environ.get("ProgramFiles", r"C:\Program Files")
    program_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")

    extra_paths = [
        # WinGet links & packages (FFmpeg and CLI tools)
        os.path.join(local_app_data, "Microsoft", "WinGet", "Links"),
        os.path.join(local_app_data, "Microsoft", "WinGet", "Packages"),
        # FFmpeg common install directories
        r"C:\ffmpeg\bin",
        os.path.join(program_files, "ffmpeg", "bin"),
        os.path.join(program_files_x86, "ffmpeg", "bin"),
        os.path.join(local_app_data, "ffmpeg", "bin"),
        # Python Scripts directories
        os.path.join(sys.prefix, "Scripts"),
    ]

    # Search for any ffmpeg.exe in WinGet Packages subdirectories
    winget_pkg_dir = os.path.join(local_app_data, "Microsoft", "WinGet", "Packages")
    if os.path.isdir(winget_pkg_dir):
        try:
            for entry in os.listdir(winget_pkg_dir):
                if "ffmpeg" in entry.lower():
                    pkg_path = os.path.join(winget_pkg_dir, entry)
                    for root, dirs, files in os.walk(pkg_path):
                        if "ffmpeg.exe" in (f.lower() for f in files):
                            extra_paths.append(root)
                            break
        except Exception:
            pass

    # Add standard Windows Python Scripts directories
    for ver in ["313", "312", "311", "310", "39"]:
        extra_paths.append(os.path.join(local_app_data, "Programs", "Python", f"Python{ver}", "Scripts"))
        extra_paths.append(os.path.join(app_data, "Python", f"Python{ver}", "Scripts"))
else:
    for v in ["3.9", "3.10", "3.11", "3.12", "3.13"]:
        p = os.path.expanduser(f"~/Library/Python/{v}/lib/python/site-packages")
        if os.path.exists(p) and p not in sys.path:
            sys.path.insert(0, p)

    extra_paths = [
        "/opt/homebrew/bin",
        "/opt/homebrew/sbin",
        "/usr/local/bin",
        "/usr/bin",
        "/bin",
        "/usr/sbin",
        "/sbin",
        os.path.expanduser("~/.local/bin"),
        os.path.expanduser("~/Library/Python/3.9/bin"),
        os.path.expanduser("~/Library/Python/3.10/bin"),
        os.path.expanduser("~/Library/Python/3.11/bin"),
        os.path.expanduser("~/Library/Python/3.12/bin"),
        os.path.expanduser("~/Library/Python/3.13/bin"),
    ]

# Prepend valid extra paths using platform-correct separator
valid_extra_paths = [p for p in extra_paths if p and os.path.isdir(p)]
current_path = os.environ.get("PATH", "")
if valid_extra_paths:
    os.environ["PATH"] = os.pathsep.join(valid_extra_paths) + (os.pathsep + current_path if current_path else "")


# Regex pattern to catch genuine prolonged hesitation stalls (e.g. ehmm, uhmmm, eeeee, mmmm, hmmm)
# Strictly excludes ambiguous short particles (eh, ah, oh, ih, mh) to protect natural speech.
HESITATION_PATTERN = re.compile(
    r"^(?:e+h+m+|u+h+m+|e{3,}|u{3,}|m{3,}|h+m{2,}|m{2,}h+)$"
)

HESITATION_WORDS = {
    # Italian vocalizations & prolonged hesitations (unambiguous vocal stall sounds)
    "ehm", "ehmm", "ehmmm", "ehmmmm",
    "uhm", "uhmm", "uhmmm", "uhmmmm",
    "eee", "eeee", "eeeee", "eeeeee",
    "mmm", "mmmm", "mmh", "mmmh", "mhm", "mhmm",
    "hmm", "hmmm", "hmmmm",

    # English vocalizations
    "um", "umm", "ummm", "ummmm",
    "erm", "ermm", "ermmm",
    "mm-hmm",

    # French
    "euh", "euhh", "euhhh",

    # German
    "ähm", "äähm", "öhm",

    # Spanish
    "em", "emm",
}

VERBAL_FILLER_WORDS = {
    # Italian conversational particles (strictly non-essential, opt-in only)
    "cioè", "cioe",
    "praticamente",

    # English
    "basically",
    "literally",
}

LANGUAGE_PROMPTS = {
    "it": "Trascrizione audio con esitazioni vocali: ehm, uhm, eee, mmh.",
    "en": "Audio transcription with vocal hesitations: um, uh, erm, hmm.",
    "es": "Transcripción de audio con dudas: em, mmm.",
    "fr": "Transcription audio avec hésitations: euh, mmm.",
    "de": "Audio-Transkription mit Verzögerungen: äh, ähm, öhm.",
}

def report_progress(percent, message):
    print(f"PROGRESS:{percent}:{message}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="TrimBin Whisper Transcription Helper")
    parser.add_argument("--input", required=True, help="Input media file path")
    parser.add_argument("--model", default="base", help="Whisper model (tiny, base, turbo, small, medium)")
    parser.add_argument("--language", default="auto", help="Language code (it, en, es, auto, etc.)")
    parser.add_argument("--output", required=True, help="Output JSON path")

    args = parser.parse_args()

    input_file = args.input
    raw_model = args.model or "base"
    language = args.language or "auto"
    output_path = args.output

    if not os.path.exists(input_file):
        err = {"success": False, "error": f"Media file not found: {input_file}"}
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(err, f, ensure_ascii=False)
        print(f"RESULT_FILE:{output_path}", flush=True)
        sys.exit(1)

    report_progress(10, "Initializing neural transcription environment...")

    # Load required ML libraries with pip fallback
    try:
        import torch
        import numpy
        import whisper
        import tqdm
    except ImportError as e:
        report_progress(12, "Installing required Whisper modules...")
        import subprocess
        try:
            subprocess.check_call([
                sys.executable, "-m", "pip", "install", "--user",
                "openai-whisper", "torch", "numpy<2.0.0", "tqdm"
            ])
            import torch
            import numpy
            import whisper
            import tqdm
        except Exception as install_err:
            err = {
                "success": False,
                "error": f"Whisper Python package missing ({str(e)}). Run in terminal: pip install openai-whisper \nDetails: {str(install_err)}"
            }
            with open(output_path, "w", encoding="utf-8") as f:
                json.dump(err, f, ensure_ascii=False)
            print(f"RESULT_FILE:{output_path}", flush=True)
            sys.exit(1)

    try:
        num_cores = os.cpu_count() or 8
        torch.set_num_threads(num_cores)
    except Exception:
        pass

    model_map = {
        "tiny": "tiny",
        "base": "base",
        "turbo": "turbo",
        "large-v3-turbo": "large-v3-turbo",
        "studio": "turbo",
        "small": "small",
        "medium": "medium",
    }
    model_name = model_map.get(raw_model.lower(), raw_model)

    report_progress(18, f"Loading neural model weights ({model_name})...")

    stop_heartbeat = False
    last_pct = 20

    def heartbeat_worker():
        start_t = time.time()
        while not stop_heartbeat:
            time.sleep(1.0)
            elapsed = int(time.time() - start_t)
            elapsed_str = f"{elapsed//60:02d}:{elapsed%60:02d}"
            if last_pct < 95:
                report_progress(last_pct, f"Transcribing audio ({elapsed_str} elapsed)...")

    # Hook tqdm progress bar for real-time percentage updates
    try:
        orig_tqdm = tqdm.tqdm
        def custom_tqdm(*t_args, **t_kwargs):
            t_kwargs['disable'] = False
            p = orig_tqdm(*t_args, **t_kwargs)
            orig_update = p.update
            def new_update(n=1):
                nonlocal last_pct
                try:
                    orig_update(n)
                    if p.total and p.total > 0:
                        pct = min(94, 20 + int((p.n / p.total) * 75))
                        last_pct = pct
                        cur_sec = int(p.n / 100)
                        tot_sec = int(p.total / 100)
                        cur_str = f"{cur_sec//3600:02d}:{(cur_sec%3600)//60:02d}:{cur_sec%60:02d}"
                        tot_str = f"{tot_sec//3600:02d}:{(tot_sec%3600)//60:02d}:{tot_sec%60:02d}"
                        report_progress(pct, f"Transcribing [{cur_str} / {tot_str}] ({pct}%)")
                except Exception:
                    pass
            p.update = new_update
            return p

        whisper.transcribe.__globals__['tqdm'].tqdm = custom_tqdm
    except Exception:
        pass

    hb_thread = threading.Thread(target=heartbeat_worker, daemon=True)
    hb_thread.start()

    try:
        try:
            model = whisper.load_model(model_name)
        except Exception as load_err:
            err_str = str(load_err)
            if "CERTIFICATE_VERIFY_FAILED" in err_str or "SSL" in err_str or "certificate" in err_str.lower() or "urlopen" in err_str:
                report_progress(19, "SSL certificate check failed, retrying model download with bypass...")
                enable_unverified_ssl()
                try:
                    model = whisper.load_model(model_name)
                except Exception as retry_err:
                    if model_name in ["turbo", "large-v3-turbo"]:
                        model = whisper.load_model("base")
                    else:
                        raise retry_err
            elif model_name in ["turbo", "large-v3-turbo"]:
                model_name = "medium"
                report_progress(19, "Fallback to medium neural model...")
                model = whisper.load_model(model_name)
            else:
                raise load_err

        last_pct = 25
        report_progress(25, "Decoding audio stream and transcribing...")

        kwargs = {
            "fp16": False,
            "verbose": False,
            "condition_on_previous_text": False,
            "word_timestamps": True,
            "no_speech_threshold": 0.6,
            "logprob_threshold": -1.0,
            "compression_ratio_threshold": 2.4,
        }
        if language and language not in ["auto", "Auto-Detect"]:
            kwargs["language"] = language
            prompt_key = language.lower()[:2]
            if prompt_key in LANGUAGE_PROMPTS:
                kwargs["initial_prompt"] = LANGUAGE_PROMPTS[prompt_key]
        else:
            kwargs["initial_prompt"] = "Audio transcription with vocal hesitations: ehm, uhm, eee, um, erm, hmm."

        start_t = time.time()
        result = model.transcribe(input_file, **kwargs)
        elapsed = time.time() - start_t

        stop_heartbeat = True

        raw_segments = result.get("segments", [])
        formatted_segments = []
        valid_id = 1
        junk_chars = string.punctuation + " \t\n…·•~"

        detected_fillers = []
        filler_count = 0

        for seg in raw_segments:
            t = (seg.get("text") or "").strip()
            if not t:
                continue
            clean_text = t.strip(junk_chars)
            if not clean_text or len(clean_text) == 0:
                continue
            if seg.get("no_speech_prob", 0.0) > 0.85:
                continue

            seg_start = round(float(seg.get("start", 0)), 2)
            seg_end = round(float(seg.get("end", 0)), 2)

            raw_words = seg.get("words", [])
            seg_words = []

            if raw_words:
                for w in raw_words:
                    w_text = w.get("word", "")
                    w_start = round(float(w.get("start", seg_start)), 3)
                    w_end = round(float(w.get("end", seg_end)), 3)
                    w_prob = float(w.get("probability", 1.0))
                    clean_w = w_text.lower().strip(junk_chars)

                    is_hesitation = clean_w in HESITATION_WORDS or bool(HESITATION_PATTERN.match(clean_w))
                    is_verbal = clean_w in VERBAL_FILLER_WORDS
                    is_filler = is_hesitation or is_verbal
                    filler_id = None
                    tier = None

                    if is_filler and (w_end - w_start) >= 0.18:
                        filler_count += 1
                        filler_id = f"filler-{filler_count}"
                        tier = "hesitation" if is_hesitation else "verbal"
                        detected_fillers.append({
                            "id": filler_id,
                            "word": w_text.strip(),
                            "cleanWord": clean_w,
                            "start": w_start,
                            "end": w_end,
                            "duration": round(w_end - w_start, 3),
                            "tier": tier,
                            "segmentId": valid_id,
                            "confidence": round(w_prob, 2),
                        })

                    seg_words.append({
                        "word": w_text,
                        "start": w_start,
                        "end": w_end,
                        "isFiller": is_filler,
                        "fillerId": filler_id,
                        "tier": tier,
                    })
            else:
                split_words = t.split()
                if split_words:
                    word_duration = (seg_end - seg_start) / max(1, len(split_words))
                    for wi, sw in enumerate(split_words):
                        clean_w = sw.lower().strip(junk_chars)
                        w_start = round(seg_start + wi * word_duration, 3)
                        w_end = round(w_start + word_duration, 3)
                        is_hesitation = clean_w in HESITATION_WORDS or bool(HESITATION_PATTERN.match(clean_w))
                        is_verbal = clean_w in VERBAL_FILLER_WORDS
                        is_filler = is_hesitation or is_verbal
                        filler_id = None
                        tier = None

                        if is_filler and (w_end - w_start) >= 0.18:
                            filler_count += 1
                            filler_id = f"filler-{filler_count}"
                            tier = "hesitation" if is_hesitation else "verbal"
                            detected_fillers.append({
                                "id": filler_id,
                                "word": sw.strip(),
                                "cleanWord": clean_w,
                                "start": w_start,
                                "end": w_end,
                                "duration": round(w_end - w_start, 3),
                                "tier": tier,
                                "segmentId": valid_id,
                                "confidence": 0.9,
                            })

                        seg_words.append({
                            "word": sw,
                            "start": w_start,
                            "end": w_end,
                            "isFiller": is_filler,
                            "fillerId": filler_id,
                            "tier": tier,
                        })

            formatted_segments.append({
                "id": valid_id,
                "start": seg_start,
                "end": seg_end,
                "text": t,
                "words": seg_words
            })
            valid_id += 1

        detected_lang = result.get("language", language)
        full_text = result.get("text", "").strip()

        output_data = {
            "success": True,
            "fullText": full_text,
            "segments": formatted_segments,
            "fillerWords": detected_fillers,
            "language": detected_lang,
            "duration": formatted_segments[-1]["end"] if formatted_segments else 0
        }

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(output_data, f, ensure_ascii=False, indent=2)

        report_progress(100, f"Transcription completed: {len(formatted_segments)} segments, {len(detected_fillers)} filler words detected ({round(elapsed, 1)}s)!")
        print(f"RESULT_FILE:{output_path}", flush=True)

    except Exception as e:
        stop_heartbeat = True
        err = {
            "success": False,
            "error": f"Transcription error: {str(e)}"
        }
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(err, f, ensure_ascii=False)
        print(f"RESULT_FILE:{output_path}", flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
