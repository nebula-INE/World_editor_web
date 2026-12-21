# Axral WorldCode

**Axral WorldCode** は、文章から世界観データを構造化し、関係図・時間軸・整合性検証・創作作業を一つの環境で扱う Worldbuilding / Story Authoring ツールです。

ブラウザー版とデスクトップ版は、同じ **React + TypeScript** アプリケーションを使用します。デスクトップ版は Electron でパッケージ化されます。

## 主な機能

- **Text-first Worldbuilding** — Codex Syntax と文章を編集し、Entity / Relation を解析してグラフに反映します。
- **Graph Canvas** — Entity と Relation を可視化し、レイヤーごとに整理できます。
- **Candidate Review** — 自然文から抽出した関係候補を確認して採用・無視できます。候補はユーザーが承認するまで確定情報になりません。
- **Timeline & Branches** — Event を時系列に適用し、特定時点の世界状態や分岐した世界線を扱えます。
- **Consistency Checks** — 時系列・空間・文章上の属性・視点/知識などをルールベースで検査し、矛盾や参照漏れを提示します。
- **Story Authoring** — 章・シーン・文章ブロックを使った創作ワークフローを提供します。
- **Analysis Tools** — Semantic Search、Impact Map、Relationship Graph、World Bible などを利用できます。
- **Project Files** — Timeline、グラフ位置、Branch、Custom Layer などを含むプロジェクトを保存・復元できます。

## 対応環境

| 種類 | 技術 / 出力 |
| --- | --- |
| Web | React 19 / TypeScript / Vite |
| Desktop | Electron + Web版と共通のReact/TypeScriptアプリ |
| Windows | x64 NSISインストーラー |
| macOS | Intel / Apple Silicon向けDMG・ZIP |
| Linux | x64 AppImage・DEB |

デスクトップ版のビルド方法は [DESKTOP_BUILD.md](DESKTOP_BUILD.md) を参照してください。

## セットアップ

Node.js 22以降とnpmを用意してください。

```bash
npm install
npm run dev
```

ブラウザー版の本番ビルド:

```bash
npm run build
npm run preview
```

デスクトップ版の起動:

```bash
npm run desktop
```

デスクトップ用インストーラーの生成:

```bash
npm run build:desktop
```

生成物は `release/` に出力されます。

## テスト・検証

```bash
# TypeScript型チェック
npm run lint

# Project / Story codec と安定IDの契約テスト
npm run test:project-contract

# 実際のUIを使ったプロジェクトOpen / Save / Reloadテスト
npx playwright install chromium
npm run test:project-ui

# Incremental Parser、checkpoint、token cache、履歴/検索関連の検証
npm run test:architecture-hardening

# Python版からの移植・実行経路の契約検証
npm run test:python-migration

# 本番ビルド
npm run build
```

GitHub Actions ではWebビルド、プロジェクト契約、デスクトップパッケージを検証します。デスクトップのインストーラーはWindows・macOS・Linuxの各Runnerで生成されます。

## データ形式

- **`.axral.json`** — WorldCodeプロジェクト。本文、Event、Graph Position、Timeline、Branch、Custom Layer、候補の無視状態などを保存します。
- **`.axral-story.json`** — Story Authoring用の独立したデータ形式です。WorldCodeプロジェクトとは別に管理します。
- **Canonical JSON** — 解析されたEntity / Relationデータのエクスポートです。

プロジェクトを別の端末へ移す場合は、Markdown本文だけでなく `.axral.json` を保存してください。ブラウザーの `localStorage` にある表示・作業状態だけでは、別端末に移行できません。

## 設計原則

1. 明示的に記述されたCodex Syntaxは決定論的に解析します。
2. 自然文から抽出した情報は候補として提示し、ユーザーの承認なしに確定しません。
3. Canvas由来の変更で人間が書いた本文を無断で上書きしません。
4. 矛盾検出は助言として提示し、既存の設定や文章を自動削除しません。
5. Web / Desktop間のデータ互換性は共通fixtureと往復テストで検証します。

自然文解析は現状ルールベースが中心です。完全な自然言語理解や、LLMによる設定の自動確定を提供するものではありません。

## Repository Layout

- `src/` — 現行Web / Desktop共通のReact・TypeScript実装
- `src/core/` — Parser、World State、Project Codec、Timeline、Linter、Storyなどのコアロジック
- `src/components/` — UIコンポーネント
- `electron/` — デスクトップシェル
- `scripts/` — 契約・UI・アーキテクチャ検証スクリプト
- `tests/fixtures/` — Web / Desktopで共有するデータfixture
- `plan.md` — 開発ロードマップ
- `legacy/python-reference/` — 移植監査用に保管した旧PySide6実装。実行・ビルド・配布には使用しません。現行実装は `src/` と `electron/` を参照してください。
- `docs/python-to-typescript-migration.md` — Python版からの機能対応表と移植状況。

## Release Notes

- CIでのビルド成功は、すべてのOSでの実機操作やWeb ↔ Desktopの双方向ファイル互換性を完全に証明するものではありません。
- クロスプラットフォームのリリース前には、実際のプロジェクトファイルを両方向で開き直し、全フィールドが保持されることを確認してください。
- CIで生成されるmacOSパッケージは、現状コード署名・公証されていません。
