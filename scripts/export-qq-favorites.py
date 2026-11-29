#!/usr/bin/env python3
"""从 QQ 音乐本地缓存导出收藏清单，不读取登录信息或下载音频。"""

import csv
import json
import sqlite3
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo


ROOT = Path(__file__).resolve().parents[1]
DATABASE = Path.home() / (
    "Library/Containers/com.tencent.QQMusicMac/Data/Library/"
    "Application Support/QQMusicMac/qqmusic.sqlite"
)
AUDIO_URLS = {
    341950814: (
        "https://wyy-alive-0o0.oss-cn-beijing.aliyuncs.com/music/"
        "%E5%BE%90%E7%A7%89%E9%BE%99-%E5%83%8F%E9%9B%BE.m4a"
    ),
}


def export():
    with sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True) as database:
        database.execute("BEGIN")
        folder_id, name, expected = database.execute(
            "SELECT seq, folderName, foldercount FROM NEWFOLDERS "
            "WHERE folderid = 201 AND folderName = '我喜欢' "
            "ORDER BY seq DESC LIMIT 1"
        ).fetchone()
        rows = database.execute(
            "SELECT s.id, s.type, s.name, s.singer, s.album, "
            "s.K_SONG_RESERVE1, s.K_SONG_RESERVE12 "
            "FROM NEWFOLDERSONGS f JOIN SONGS s ON s.id = f.id AND s.type = f.type "
            "WHERE f.seq = ? ORDER BY f.addtime DESC",
            (folder_id,),
        ).fetchall()

    tracks = []
    for index, (song_id, song_type, title, singer, album, mid, duration) in enumerate(rows, 1):
        track = {
            "index": index,
            "qqId": song_id,
            "qqType": song_type,
            "qqMid": mid or None,
            "title": title,
            "artists": singer.splitlines(),
            "album": album or None,
            "durationSeconds": duration / 1000 if duration else None,
            "qqUrl": f"https://y.qq.com/n/ryqq_v2/songDetail/{song_id}" if song_type == 13 else None,
            "audioUrl": AUDIO_URLS.get(song_id),
        }
        track["missingFields"] = [
            key for key in ("qqMid", "album", "durationSeconds", "qqUrl")
            if track[key] is None
        ]
        tracks.append(track)

    counts = {
        "qqLinks": sum(track["qqUrl"] is not None for track in tracks),
        "audioSources": sum(track["audioUrl"] is not None for track in tracks),
        "missingSongMids": sum(track["qqMid"] is None for track in tracks),
        "missingDurations": sum(track["durationSeconds"] is None for track in tracks),
        "missingAlbums": sum(track["album"] is None for track in tracks),
    }
    catalog = {
        "name": name,
        "exportedAt": datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds"),
        "source": "QQ 音乐本地收藏缓存",
        "folderCount": expected,
        "total": len(tracks),
        "counts": counts,
        "tracks": tracks,
    }
    output = ROOT / "data"
    output.mkdir(exist_ok=True)
    (output / "qq-favorites.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    with (output / "qq-favorites.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow([
            "序号", "歌名", "歌手", "专辑", "时长（秒）", "QQ 音乐链接",
            "音源状态", "OSS 播放链接", "待补字段", "QQ 歌曲 ID",
        ])
        labels = {"qqMid": "QQ 标识", "album": "专辑", "durationSeconds": "时长", "qqUrl": "QQ 链接"}
        for track in tracks:
            writer.writerow([
                track["index"], track["title"], " / ".join(track["artists"]),
                track["album"], track["durationSeconds"], track["qqUrl"],
                "已有 OSS 音源" if track["audioUrl"] else "未导入音源",
                track["audioUrl"], "、".join(labels[key] for key in track["missingFields"]),
                track["qqId"],
            ])
    print(json.dumps({"total": len(tracks), "folderCount": expected, **counts}, ensure_ascii=False))


if __name__ == "__main__":
    export()
