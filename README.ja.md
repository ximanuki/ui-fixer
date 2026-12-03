# UI Fixer

![UI Fixer Studio](docs/studio-preview.png)

[English README](README.md)

UI Fixer はスクリーンショットに画面の修正指示を書き込むローカルツールです。
要素への吸着や矩形・ピンで対象を示し、変更内容を添えて、AI コーディングエージェントに
渡せる Markdown、JSON、注釈入り画像、範囲別クロップを出力します。Claude Code、
Codex、Antigravity、Cursor、OpenCode Go などと組み合わせて使えます。

## クイックスタート

[Bun](https://bun.sh/) をインストールし、次のコマンドを実行します。

```sh
bunx ui-fixer ./screenshots
```

ソースから起動する場合:

```sh
bun run src/cli.ts --dir ./screenshots --lang en
bun run src/cli.ts ./screenshots --lang ja
```

macOS / Windows / Linux に対応しており（[Bun](https://bun.sh/) 上で動作し、macOS では `⌘`、
Windows / Linux では `Ctrl` 表記へ自動切替）、トラックパッドでも通常のマウスでも操作
できます。サーバーは `127.0.0.1` だけで待ち受けます。対話型ターミナルではブラウザーを
開きます。自動で開かない場合は `--no-open`、保存先を変える場合は `--out ./report` を
指定します。

サーバーなしで使える HTML を作るには:

```sh
bun run src/cli.ts --dir ./screenshots --build-static report.html
```

静的 HTML の作業データはブラウザー内に保存されます。必要なファイルは画面から
ダウンロードしてください。

## スマートフォン・タブレット対応

iOS、iPadOS、Android のスマートフォンとタブレットで、**縦画面・横画面のどちらにも対応**
しています（端末の回転に合わせて自動フィットし、高さの狭い横画面でも操作欄が収まるよう
自動調整します）。スマートフォンではコンパクトな上部バーと画面下部のツールドックを使い、
画面一覧と注釈一覧は下から開くシートで表示します。タブレットではキャンバスを広く取り、
画面一覧と注釈一覧を左右から開くドロワー（横向き大画面では 3 ペイン）で表示します。
2本指のピンチでズームしながら移動でき、Hand/Pan ツールまたは `H` キーを使うと、1本指や
ポインターのドラッグでキャンバスを移動できます。`--build-static` で作成した単一 HTML
ファイルをモバイル端末で確認する用途にも適しています。

## 主な機能

- 要素に吸着する注釈、ピン、矩形、1:1 の正方形を追加
- 注釈ごとに意図タグと具体的な修正内容を記録
- 画面の移動・ズーム、注釈の移動・サイズ変更、取り消し・やり直し
- Markdown と JSON の指示書、注釈入り PNG、注釈ごとのクロップを出力
- 英語と日本語を切り替え。選択言語はブラウザーに保存され、`--lang` で起動時の言語を指定
- 外部 npm 依存、テレメトリー、ネットワーク通信なし

## トラックパッドとキーボード

| 操作 | ショートカット |
| --- | --- |
| トラックパッド／ホイールでパン | 2本指スワイプまたはスクロール（`Shift+スクロール` で横移動） |
| ズーム | ピンチ、`⌘+スクロール`（macOS）、または `Ctrl+スクロール`（Windows / Linux） |
| スマート選択 | `V` |
| 要素・ピンツール | `P` |
| 矩形ツール | `R` |
| 正方形 1:1 ツール | `S` |
| Hand / Pan ツール | `H` |
| 正方形に固定 | ドラッグ中に `Shift` |
| マウスでパン | `Space`+ドラッグ。中央ボタンのドラッグにも対応 |
| 注釈を保存 | `Cmd+Enter` または `Ctrl+Enter` |
| 取り消し・やり直し | `Cmd+Z` / `Cmd+Shift+Z` または `Ctrl+Z` / `Ctrl+Y` |
| 画像を貼り付け | `Cmd+V` または `Ctrl+V` |
| 画面にフィット・等倍 | `0` / `1` |

## 要素への吸着

スクリーンショットと同じ場所に `.elements.json` を置くと、UI Fixer は要素の矩形に
吸着し、要素情報を指示書に含めます。[Playwright 用ヘルパー](adapters/playwright-elements.mjs)
でページを撮影し、対応ファイルを生成できます。

```js
import { captureWithElements } from "./adapters/playwright-elements.mjs";

await captureWithElements(page, "dashboard.png", { fullPage: true });
```

Web、macOS、iOS、Flutter、Figma から作成する方法は
[スキーマと作成ガイド](adapters/ELEMENTS_SCHEMA.md)を参照してください。

## セキュリティとプライバシー

- サーバーは `127.0.0.1` のみで待ち受けます。
- 起動ごとにランダムな CSRF トークンを作り、`X-UI-Fixer-Token` で検証します。
- `Host` と `Origin` を検証します。
- ファイル操作ではパストラバーサルや外部へ出るシンボリックリンクを拒否します。
  書き込み先では、リンク先が存在しないシンボリックリンクも拒否します。
- 画像アップロードの上限は 20 MB です。
- 外部 npm 依存、テレメトリー、ネットワーク通信はありません。

## ライセンス

MIT。詳細は [LICENSE](LICENSE) を参照してください。
