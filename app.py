import streamlit as st
import streamlit.components.v1 as components
from streamlit.runtime import get_instance
from engine import ROOT, atomic, export, probe, Path, json
import hashlib, time

st.set_page_config(
    page_title="Football Vision AI · Montage",
    layout="wide",
    initial_sidebar_state="collapsed",
)
st.markdown(
    """<style>header,[data-testid=stToolbar]{display:none!important}.block-container{padding:.45rem 1rem 1rem;max-width:1800px}
[data-testid=stVerticalBlock]{gap:.38rem}body,.stApp{background:#090f14;color:#e8f1f5}iframe{border:0}
.brand{font:700 21px 'Segoe UI';padding:7px 0}.brand span{color:#45efac;font-size:15px;margin-left:20px}
</style>""",
    unsafe_allow_html=True,
)
editor = components.declare_component("foot_editor", path=str(ROOT / "editor"))


@st.cache_data(show_spinner=False)
def inspect_media(path, mtime):
    return probe(path)


def store(upload):
    data = upload.getbuffer()
    file = (
        ROOT
        / "medias"
        / (hashlib.sha256(data).hexdigest()[:10] + "_" + Path(upload.name).name)
    )
    if not file.exists():
        atomic(file, data)
    return file


a, b, c, d = st.columns([5, 2, 2, 2])
a.markdown(
    '<div class="brand">⚽ Football Vision AI <span>✂　Montage pédagogique</span></div>',
    unsafe_allow_html=True,
)
with b.popover("Importer une vidéo", use_container_width=True):
    upload = st.file_uploader(
        "Vidéo locale", type=["mp4", "mov", "webm", "mkv", "avi", "m4v"]
    )
    if upload and st.button("Utiliser cette vidéo"):
        st.session_state.source = store(upload)
        st.session_state.pop("project", None)
        st.rerun()
    sources = list(ROOT.parent.glob("*.mp4")) + [
        f
        for f in (ROOT / "medias").iterdir()
        if f.suffix.lower() in (".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v")
    ]
    choice = st.selectbox("Bibliothèque", sources, format_func=lambda f: f.name)
    if choice and st.button("Charger"):
        st.session_state.source = choice
        st.session_state.pop("project", None)
        st.rerun()
with c.popover("Projets", use_container_width=True):
    projects = sorted(
        (ROOT / "projets").glob("*.json"), key=lambda f: -f.stat().st_mtime
    )
    saved = st.selectbox(
        "Montages enregistrés",
        projects,
        format_func=lambda f: (
            json.loads(f.read_text(encoding="utf8"))["name"] + " · " + f.stem[:5]
        ),
    )
    if saved and st.button("Ouvrir le montage"):
        doc = json.loads(saved.read_text(encoding="utf8"))
        st.session_state.source = Path(doc["source"])
        st.session_state.project = doc
        st.rerun()
    if st.button("Nouveau sur cette vidéo"):
        st.session_state.pop("project", None)
        st.rerun()
    st.caption(
        "Enregistrer avant de changer de vidéo. Les projets référencent leur source."
    )
with d.popover("Voix et exports", use_container_width=True):
    voice = st.file_uploader(
        "Commentaire audio", type=["wav", "mp3", "m4a", "ogg", "aac"]
    )
    if voice:
        store(voice)
    latest = st.selectbox(
        "Fichier à télécharger",
        sorted((ROOT / "exports").glob("*.mp4"), reverse=True),
        format_func=lambda f: f.name,
    )
    if latest and st.button("Préparer le téléchargement"):
        st.download_button(
            "Télécharger", latest.read_bytes(), file_name=latest.name, mime="video/mp4"
        )
    st.caption(str(ROOT / "exports"))
src = st.session_state.setdefault("source", ROOT.parent / "Test.mp4")
if not src.is_file():
    st.info("Importez une vidéo pour commencer.")
    st.stop()
import uuid, subprocess

if "project" not in st.session_state:
    st.session_state.project = dict(
        id=uuid.uuid4().hex[:12], source=str(src), name=src.stem, state=None
    )
doc = st.session_state.project
info = inspect_media(str(src), src.stat().st_mtime_ns)
media = src
codec = subprocess.check_output(
    [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_name",
        "-of",
        "csv=p=0",
        str(src),
    ]
).strip()
if src.suffix.lower() != ".mp4" or codec != b"h264":
    media = (
        ROOT
        / "medias"
        / (
            hashlib.sha256(
                (str(src) + str(src.stat().st_mtime_ns)).encode()
            ).hexdigest()[:12]
            + ".mp4"
        )
    )
    if not media.exists():
        with st.spinner("Préparation du lecteur…"):
            tmp = media.with_suffix(".tmp.mp4")
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-y",
                    "-i",
                    str(src),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-threads",
                    "4",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    str(tmp),
                ],
                check=True,
            )
            tmp.replace(media)
url = get_instance().media_file_mgr.add(str(media), "video/mp4", "studio-source")
voices = {
    f.name: f
    for f in (ROOT / "medias").iterdir()
    if f.suffix.lower() in (".wav", ".mp3", ".m4a", ".ogg", ".aac")
}
import mimetypes

voice_urls = {
    k: get_instance().media_file_mgr.add(
        str(path), mimetypes.guess_type(k)[0] or "audio/mpeg", "voice-" + k
    )
    for k, path in voices.items()
}
event = editor(
    url=url,
    info=info,
    doc=doc,
    voices=list(voices),
    voiceURLs=voice_urls,
    status=st.session_state.pop("outcome", ""),
    key="edit" + doc["id"],
    default=None,
)
if event and event["nonce"] != st.session_state.get("last"):
    st.session_state.last = event["nonce"]
    state = event["state"]
    doc.update(state=state, name=state["name"])
    target = ROOT / "projets" / (doc["id"] + ".json")
    atomic(target, json.dumps(doc, ensure_ascii=False).encode())
    if event["action"] == "export":
        bar = st.progress(0.0, "Encodage en cours…")
        try:
            t = time.perf_counter()
            mode = event["mode"]
            if mode == "Arrêt seul":
                e = next(x for x in state["stops"] if x["id"] == event["focus"])
                state = dict(state, a=e["t"], b=e["t"] + 1 / info["fps"], stops=[e])
            file = export(
                src,
                info,
                state,
                event["layers"],
                voices,
                mode,
                int(event["height"]),
                bar.progress,
            )
            bar.empty()
            st.toast(
                f"Export terminé en {time.perf_counter() - t:.1f} s · Voix et exports"
            )
            st.session_state.outcome = "Export terminé · Voix et exports"
        except Exception as exc:
            bar.empty()
            st.error(str(exc))
            st.stop()
    else:
        st.session_state.outcome = "Enregistré"
    st.rerun()
