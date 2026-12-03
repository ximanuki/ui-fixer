# UI Fixer

![UI Fixer Studio](docs/studio-preview.png)

[English README](README.md)

UI Fixer はスクリーンショットに画面の修正指示を書き込むローカルツールです。
要素への吸着や矩形・ピンで対象を示し、変更内容を添えて、AI コーディングエージェントに
渡せる Markdown、JSON、注釈入り画像、範囲別クロップを出力します。Claude Code、
Codex、Antigravity、Cursor、OpenCode Go などと組み合わせて使えます。

## クイックスタート

[Bun](https://bun.sh/)（`>= 1.1.0`。Bun の API で直接動作するため Node.js 単体では動作せず、外部 npm 依存もゼロです）をインストールし、GitHub から直接実行できます。

```sh
bunx github:ximanuki/ui-fixer ./screenshots
```

リポジトリをクローンして、同梱のサンプル画面をすぐに試すこともできます。

```sh
git clone https://github.com/ximanuki/ui-fixer.git
cd ui-fixer
bun run src/cli.ts ./examples/demo
```

起動時の表示言語を指定する場合:

```sh
bun run src/cli.ts --dir ./screenshots --lang en
bun run src/cli.ts ./screenshots --lang ja
```

macOS / Windows / Linux に対応しており（macOS では `⌘`、Windows / Linux では `Ctrl`
表記へ自動切替）、トラックパッドでも通常のマウスでも操作できます。サーバーはセキュリティ上
`127.0.0.1` のみで待ち受け、対話型ターミナルではブラウザーを開きます。自動で開かない
場合は `--no-open`、保存先を変える場合は `--out ./report` を指定してください。

ローカルサーバーをネットワークへ公開せず、別のスマートフォンやタブレット実機で確認したい
場合は、自己完結型の単一 HTML ファイルを生成します。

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
- 外部 npm 依存とテレメトリーなし。外部ネットワークへの通信も行いません

## HTML プロトタイプと localhost のライブ確認

ローカルの HTML プロトタイプを直接開けます。画像と HTML を同じディレクトリに置いた
場合は、画像と HTML の両方を画面一覧に表示します。相対アセットは HTML ファイルの
ディレクトリ、または `--dir` で指定したディレクトリ内からのみ配信します。

```sh
bun run src/cli.ts ./prototype.html
bun run src/cli.ts --dir ./examples/demo
```

起動中のローカル開発サーバーを確認する場合は、UI Fixer のプロキシ経由で表示します。

```sh
bun run src/cli.ts --url http://localhost:3000
```

Studio は `/__ui-fixer__/` で開きます。**Interact (I) / 操作**ではページを操作し、
**Annotate (A) / 注釈**ではライブ DOM の要素や範囲に注釈を付けます。Desktop /
Tablet / Mobile の表示サイズを選び、Route 欄からプロキシ内の画面遷移ができます。
要素注釈にはライブ DOM から取得した CSS セレクタも含まれます。

プロキシ先として許可するのは `localhost`、`127.0.0.1`、`::1` のみです。別のオリジンへ
移動するリダイレクトはブロックします。転送リクエストから `X-UI-Fixer-Token` を除去し、
Studio はトークンを読み取った直後に `window.__UI_FIXER__` から削除します。同一オリジンの
プレビュー iframe 内のスクリプトからトークンを参照できません。

### モーションの確認

ライブ HTML と localhost 画面では、速度を `1x` から `0.1x` まで変更し、`F` キーで
動きを一時停止・再開できます。一時停止すると現在の CSS トランジションやアニメーションを
止めて注釈モードに切り替わり、再開すると操作モードに戻ります。CSS トランジションや
アニメーションの時間・イージングは自動取得され、ポップオーバー、注釈カード、
Markdown / JSON 出力に記録されます。意図タグ「動き・モーション」も利用できます。
動きのあるサンプルは
[`examples/demo/02_motion_prototype.html`](examples/demo/02_motion_prototype.html)で確認できます。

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
| ライブモーションの一時停止・再開 | `F` |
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

## 出力プロンプト例

```md
【UI Fixer 修正指示】
対象: Product Dashboard
作成: 2026-12-04T10:00:00.000Z
注釈: 1 件 / 画面 1 枚
座標: 画像の左上を原点とする実ピクセル [x, y, w, h] と、画像サイズに対する % [x, y, w, h]

## dashboard.png (1440 × 900 px)

### #1 要素 — button「Save changes」
- 座標: [1180, 24, 132, 40] px / [81.94%, 2.67%, 9.17%, 4.44%]
- 要素: role=button / label=Save changes / identifier=save-button
- 意図: 位置・余白
- コメント:
  > ボタンをページタイトルの右端に合わせてください。
```

## セキュリティとプライバシー

- サーバーは `127.0.0.1` のみで待ち受けます。
- 起動ごとにランダムな CSRF トークンを作り、`X-UI-Fixer-Token` で検証します。
- ライブ開発サーバーのプロキシ先は `localhost` / `127.0.0.1` / `::1` に限定し、
  ループバック外へのリダイレクトを拒否します。
- iframe を読み込む前に CSRF トークンを `window.__UI_FIXER__` から削除します。
- `Host` と `Origin` を検証します。
- ファイル操作ではパストラバーサルや外部へ出るシンボリックリンクを拒否します。
  書き込み先では、リンク先が存在しないシンボリックリンクも拒否します。
- 画像アップロードの上限は 20 MB です。
- 外部 npm 依存とテレメトリーはありません。外部ネットワークへの通信も行いません。

## ライセンス

MIT。詳細は [LICENSE](LICENSE) を参照してください。
