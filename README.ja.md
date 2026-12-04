<div align="center">

<img src="docs/hero-ja.png" alt="UI Fixer — ライブ UI への注釈・モーション途中停止・構造化プロンプト出力" width="100%" />

# UI Fixer

**スクリーンショット、HTML プロトタイプ、`localhost` アプリ、UI モーション確認を一つにまとめたローカル注釈スタジオ。**<br />
ライブ DOM 要素や静止画の修正箇所を正確にマークし、トランジションの途中フレームを止めて、Claude Code / Codex / Antigravity / Cursor / OpenCode Go 向けの構造化 Markdown・JSON・注釈入り画像・範囲クロップを出力します。

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2A7B67?style=flat-square&labelColor=0D1110" alt="MIT ライセンス" /></a>
  <a href="https://bun.sh/"><img src="https://img.shields.io/badge/Runtime-Bun_%3E%3D_1.1-2A7B67?style=flat-square&labelColor=0D1110" alt="ランタイム: Bun 1.1 以上" /></a>
  <img src="https://img.shields.io/badge/Dependencies-0-2A7B67?style=flat-square&labelColor=0D1110" alt="外部依存ゼロ" />
  <img src="https://img.shields.io/badge/Bind-127.0.0.1_only-2A7B67?style=flat-square&labelColor=0D1110" alt="待受: 127.0.0.1 限定" />
  <img src="https://img.shields.io/badge/Platform-macOS_%2F_Windows_%2F_Linux-2A7B67?style=flat-square&labelColor=0D1110" alt="対応 OS: macOS / Windows / Linux" />
  <a href="README.md"><img src="https://img.shields.io/badge/UI-EN_%2F_JA-2A7B67?style=flat-square&labelColor=0D1110" alt="表示言語: 英語 / 日本語" /></a>
</p>

<p>
  <a href="README.md">English</a> | <strong>日本語</strong>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="#クイックスタート">クイックスタート</a>
  &middot;
  <a href="#ライブ-html-とモーション確認">ライブ &amp; モーション確認</a>
  &middot;
  <a href="#要素の自動選択">要素スキーマ</a>
  &middot;
  <a href="#セキュリティとプライバシー">セキュリティ</a>
</p>

</div>

---

## 動作イメージ

<p align="center">
  <img src="docs/motion-demo.gif" alt="UI Fixer デモ: 静止画 3 ツール、ライブ HTML 操作、0.25x スロー再生と F キー停止による cubic-bezier 取得、複数画面一括エクスポート" width="100%" />
</p>

<p align="center">
  <em>静止画 3 ツール（<code>V</code> スマート・<code>P</code> 要素・ピン・<code>R</code> 範囲選択〔<code>Shift</code> で 1:1〕）&rarr; ライブ HTML 操作・パン &rarr; <code>0.25x</code> スロー ＋ <code>F</code> キーでモーション途中で一時停止（例: モーション進行 25% で一時停止）し、<code>cubic-bezier(0.34, 1.56, 0.64, 1)</code> を自動抽出 &rarr; 全画面まとめて Markdown / JSON 出力</em>
</p>

## 3 ステップのワークフロー

<p align="center">
  <img src="docs/workflow-3steps-ja.png" alt="3 ステップ導入フロー: 01 操作・スロー再生、02 Fキーで停止して注釈、03 構造化プロンプトを出力" width="100%" />
</p>

## テキスト指示との違い

| 従来のテキスト指示 | UI Fixer が出力する指示 |
| --- | --- |
| 「保存ボタンを見出しの右端に合わせて」 | 正確な座標 `[1180, 24, 132, 40] px`（`81.94%, 2.67%`）、`role=button / identifier=save-button`、意図タグ「位置・余白」と切り抜き PNG を添付。 |
| 「モーダルのバウンスが途中で跳ねすぎる」 | ライブ DOM セレクタ `[data-testid="deployment-modal"]` と `modalSpring 460ms cubic-bezier(0.34, 1.56, 0.64, 1)（25% で停止 · speed=0.25x · frozen）` を自動抽出。 |
| AI が推測で対象を探し、手戻りが発生する | 注釈位置・CSS 数値・注釈入り全体画像・範囲別クロップを 1 回で渡し、手戻りを減らします。 |

## 主な機能

<p align="center">
  <img src="docs/features-bento-ja.png" alt="UI Fixer の主要機能: 静止画 3 ツール、ライブ HTML & localhost プロキシ、モーション確認 & イージング取得、日英切替 0.0px & モバイル対応" width="100%" />
</p>

- **静止画 3 ツール（V スマート・P 要素・ピン・R 範囲選択〔Shift で 1:1〕）と要素自動選択**: 要素を自動選択するスマート選択（`V`）、要素・ピン（`P`）、範囲選択（`R`）を使い分けられます。`V` と `R` のどちらでも、ドラッグ中に `Shift` を押すと範囲を 1:1 の正方形に固定できます。意図タグと修正コメントを付けて、取り消し・やり直ししながら、Markdown / JSON・注釈入り PNG・注釈ごとのクロップを出力します。
- **HTML プロトタイプと `localhost` のライブプロキシ**: 静止画と同じ画面一覧でローカル HTML を開けるほか、開発サーバー（`--url http://localhost:3000`）を `/__ui-fixer__/` からプロキシ表示できます。**操作 (`I`)** と **注釈 (`A`)** を切り替え、Desktop / Tablet / Mobile の表示幅や Route 欄で画面を確認し、ライブ DOM の CSS セレクタを自動取得します。
- **アニメーション途中のモーション確認**: ライブ HTML や `localhost` 画面の再生速度を `1x` から `0.1x` まで落とし、`F` キーで動きをその場で停止できます。停止した瞬間の要素をクリックすると、CSS トランジション／アニメーションの時間・`cubic-bezier(...)`・停止位置が自動でポップオーバーと出力データへ記録されます。
- **単一 HTML 書き出しとスマートフォン・タブレット対応**: `--build-static report.html` でサーバー不要の自己完結 HTML を生成でき、ローカルサーバーをネットワークに公開せず iOS / iPadOS / Android 実機で確認できます。縦画面・横画面のどちらにも追従し、2本指ピンチズームや Hand / Pan（`H`）で快適に操作できます。
- **外部依存ゼロ・日英バイリンガル対応**: [Bun](https://bun.sh/) API のみで動作し、外部 npm 依存・テレメトリー・外部通信はありません。英語と日本語をレイアウト崩れなし（0.0px シフト）で切り替えられ（`--lang en` / `--lang ja`）、macOS の `Cmd` と Windows / Linux の `Ctrl` 表記も自動判定します。

## クイックスタート

UI Fixer の実行には [Bun](https://bun.sh/)（`>= 1.1.0`。Bun の API を直接使うため Node.js 単体では動作せず、外部 npm 依存もゼロです）が必要です。

スクリーンショットのフォルダを指定して、GitHub からそのまま起動できます。

```sh
bunx github:ximanuki/ui-fixer ./screenshots
```

リポジトリをクローンして、同梱の 3 画面サンプル（ダッシュボード画像・ライブ HTML・モーション試作画面）をすぐ試すこともできます。

```sh
git clone https://github.com/ximanuki/ui-fixer.git
cd ui-fixer
bun run src/cli.ts ./examples/demo
```

HTML プロトタイプを直接開く、または起動中のローカル開発サーバーをプロキシする場合:

```sh
bun run src/cli.ts ./prototype.html
bun run src/cli.ts --url http://localhost:3000
```

起動時の言語指定、自動ブラウザ起動の抑止、保存先フォルダの変更、サーバー不要の単一 HTML 出力:

```sh
bun run src/cli.ts --dir ./screenshots --lang ja
bun run src/cli.ts ./screenshots --lang en --out ./report --no-open
bun run src/cli.ts --dir ./screenshots --build-static report.html
```

- **macOS / Windows / Linux** に対応し、OS に合わせて `Cmd` / `Ctrl` 表記やトラックパッド・マウス操作を自動調整します。
- セキュリティのためサーバーは **`127.0.0.1` のみ**で待ち受け、対話型ターミナルではブラウザーを自動で開きます。
- `--build-static` で出力した HTML は `file://` でもローカル動作し、静的モードの作業データはブラウザー内に保存され、必要なタイミングでファイル出力できます。

## ライブ HTML とモーション確認

ローカルの HTML ファイルは単体で開けるほか、画像と同じディレクトリに置けば画面一覧へまとめて表示できます。相対アセットは HTML ファイルのあるディレクトリ、または `--dir` で指定したディレクトリ内からのみ配信します。

`--url http://localhost:3000` で開発サーバーを繋ぐと、Studio が `/__ui-fixer__/` で開きます。

- **操作 (`I`)** でタブ切替やドロワー開閉を行い、**注釈 (`A`)** に切り替えてライブ DOM 要素や範囲へマークを付けます。
- **Desktop / Tablet / Mobile** のプリセット切替と **Route** 欄から、プロキシ内の各画面へ移動できます。
- ライブ画面の要素注釈には、画面上の座標に加えて DOM から取得した CSS セレクタが自動で含まれます。

### モーション確認の手順

1. ライブ HTML または `localhost` 画面で、**速度**を `1x` から `0.1x` の間で調整します。
2. 確認したいフレームで **`F`** キーを押す（または **停止 / 再開** をクリック）と、進行中および新規の CSS トランジション・アニメーションを一時停止し、自動で**注釈モード**へ切り替わります。
3. 止まった要素を選ぶと、カーブ（`cubic-bezier(...)` など）・時間・停止率・再生速度が意図タグ「**動き・モーション**」とともにポップオーバー、注釈カード、Markdown / JSON 出力へ自動記録されます。もう一度 **`F`** を押すと**操作モード**へ戻ります。

同梱の単体サンプルは [`examples/demo/02_motion_prototype.html`](examples/demo/02_motion_prototype.html) でそのまま試せます。

セキュリティ上、プロキシ先として許可するのは `localhost`、`127.0.0.1`、`::1` のみに限定しています。別オリジンへのリダイレクトはブロックし、転送リクエストから `X-UI-Fixer-Token` を除去するとともに、Studio 初期化直後に `window.__UI_FIXER__` からトークンを削除するため、プレビュー iframe 内のスクリプトから参照できません。

## 出力プロンプト例

```md
【UI Fixer 修正指示】
対象: Product Dashboard & Motion Prototype
作成: 2026-12-04T10:00:00.000Z
注釈: 2 件 / 画面 2 枚
座標: 画像の左上を原点とする実ピクセル [x, y, w, h] と、画像サイズに対する % [x, y, w, h]

## 01_dashboard.png (1440 × 900 px)

### #1 要素 — button「Save changes」
- 座標: [1180, 24, 132, 40] px / [81.94%, 2.67%, 9.17%, 4.44%]
- 要素: role=button / label=Save changes / identifier=save-button
- 意図: 位置・余白
- コメント:
  > ボタンをページタイトルの右端に合わせてください。

## 02_motion_prototype.html (live DOM · 1440 × 900 px)

### #2 要素 — [data-testid="deployment-modal"]
- 座標: [420, 210, 520, 320] px / [29.17%, 23.33%, 36.11%, 35.56%]
- セレクタ: [data-testid="deployment-modal"]
- 意図: 動き・モーション
- モーション: modalSpring 460ms cubic-bezier(0.34, 1.56, 0.64, 1) · 25% · 0.25x · frozen
- コメント:
  > スプリングの跳ね返りを抑えて cubic-bezier(0.22, 1, 0.36, 1)・280ms へ調整してください。
```

## 要素の自動選択

スクリーンショットと同じ場所に `.elements.json` を置くと、UI Fixer が要素の範囲を自動選択し、アクセシビリティ情報や識別子を指示書へ自動で含めます。[Playwright 用ヘルパー](adapters/playwright-elements.mjs)を使えば、撮影と同時に要素データを書き出せます。

```js
import { captureWithElements } from "./adapters/playwright-elements.mjs";

await captureWithElements(page, "dashboard.png", { fullPage: true });
```

Web、macOS、iOS、Flutter、Figma から `.elements.json` を出力する仕様は [スキーマと作成ガイド](adapters/ELEMENTS_SCHEMA.md) にまとめています。

## スマートフォン・タブレット対応

iOS、iPadOS、Android のスマートフォンおよびタブレットで、**縦画面・横画面のどちらにも対応**しています。端末の回転に合わせてキャンバスを自動フィットし、高さの狭い横画面でも操作欄が収まるようレイアウトを調整します。

- **スマートフォン**: コンパクトな上部バー、画面下部の固定ツールドック、下から引き上げる画面一覧・注釈一覧シートを採用しています。
- **タブレット**: キャンバスを広く取り、左右から開くドロワー（横向き大画面では 3 ペイン）で画面一覧と注釈一覧を表示します。
- **タッチ操作と静的配信**: 2本指ピンチズームやパン、Hand / Pan（`H`）での1本指移動に対応し、`--build-static` で書き出した単一 HTML を実機でそのまま確認できます。

## トラックパッドとキーボード

トラックパッドの2本指スクロールやピンチズーム、`V` / `P` / `R` / `H` によるツール切替、`F` でのモーション停止・再開、`Cmd/Ctrl+Enter` での即時保存に対応しています。

<details>
<summary>すべてのトラックパッド・キーボードショートカットを見る</summary>

| 操作 | ショートカット |
| --- | --- |
| トラックパッド／ホイールでパン | 2本指スワイプまたはスクロール（`Shift+スクロール` で横移動） |
| ズーム | ピンチ、`Cmd+スクロール`（macOS）、または `Ctrl+スクロール`（Windows / Linux） |
| スマート選択 | `V` |
| 要素・ピンツール | `P` |
| 範囲選択ツール | `R` |
| Hand / Pan ツール | `H` |
| ライブモーションの一時停止・再開 | `F` |
| 1:1 正方形に固定 | ドラッグ中に `Shift` |
| マウスでパン | `Space`+ドラッグ。中央ボタンのドラッグにも対応 |
| 注釈を保存 | `Cmd+Enter` または `Ctrl+Enter` |
| 取り消し・やり直し | `Cmd+Z` / `Cmd+Shift+Z` または `Ctrl+Z` / `Ctrl+Y` |
| 画像を貼り付け | `Cmd+V` または `Ctrl+V` |
| 画面にフィット・等倍 | `0` / `1` |

</details>

## セキュリティとプライバシー

完全にローカル環境での利用を前提としており、`127.0.0.1` のみでの待ち受け、起動ごとの CSRF トークン検証、ループバック限定プロキシ、シンボリックリンクを含むパス境界チェックを備えています。

<details>
<summary>セキュリティとプライバシーの詳細仕様を見る</summary>

- サーバーは `127.0.0.1` のみで待ち受けます。
- 起動ごとにランダムな CSRF トークンを生成し、`X-UI-Fixer-Token` ヘッダーで検証します。
- ライブ開発サーバーのプロキシ先は `localhost` / `127.0.0.1` / `::1` に限定し、ループバック外へのリダイレクトを拒否します。
- プレビュー iframe を読み込む前に CSRF トークンを `window.__UI_FIXER__` から削除し、転送リクエストから `X-UI-Fixer-Token` を取り除きます。
- リクエストごとに `Host` と `Origin` を検証します。
- ファイル操作ではパストラバーサルや外部へ抜けるシンボリックリンクを拒否し、書き込み先ではリンク先が存在しないシンボリックリンク（dangling symlink）も拒否します。
- 画像アップロードの上限は 20 MB です。
- 外部 npm 依存、テレメトリー、外部ネットワークへの通信はありません。プロキシ機能も明示的に指定されたループバック先のみへ接続します。

</details>

## ライセンス

MIT。詳細は [LICENSE](LICENSE) を参照してください。
