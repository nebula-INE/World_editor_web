# Python → JavaScript / TypeScript 移植状況

このリポジトリでは、Web版とElectronデスクトップ版の両方で同じReact + TypeScript実装を使用します。旧PySide6版は実行対象ではなく、移植監査のため `legacy/python-reference/` に保管しています。

## 機能対応表

| 旧Python実装 | 現行JavaScript / TypeScript実装 | 状態・補足 |
| --- | --- | --- |
| `main.py` の編集・再解析・候補承認・保存処理 | `src/App.tsx`、`src/components/*` | 移植済み。UI状態と操作をReactに統合 |
| `main.py` のデスクトップ起動 | `electron/main.cjs` | 移植済み。Webと共通のReactアプリを表示 |
| `core/events.py` | `src/core/events.ts` | Event / Effect / Snapshot判定 |
| `core/indexer.py` | `src/core/indexer.ts` | 自然文からの候補抽出とConfidence |
| `core/linter.py` | `src/core/linter.ts`、`src/core/contradiction-compiler.ts` | 移植・拡張済み。4領域の矛盾検証へ拡張 |
| `core/models.py` | `src/core/models.ts` | Entity / Relation / 安定ID / WorldModel |
| `core/parser.py` | `src/core/parser.ts`、`src/core/incremental-parser.ts` | 移植・拡張済み。属性・場所・Alias・秘密・知識Directiveと増分解析を追加 |
| `core/world_state.py` | `src/core/world_state.ts` | 移植・拡張済み。位置・知識・所属履歴などのEffectを追加 |
| `ui/candidate_panel.py` | `src/components/CandidatePanel.tsx` | 候補の採用・無視 |
| `ui/graph_view.py` | `src/components/GraphView.tsx` | グラフ描画・ノード移動・Relation編集。複数選択、検索、タッチ操作などを追加 |
| `ui/linter_panel.py` | `src/components/BottomPanel.tsx` | 診断一覧、領域フィルター、行/シーンジャンプ、Quick Fix |
| `ui/timeline_panel.py` | `src/components/BottomPanel.tsx`、`src/components/AddEventModal.tsx`、`src/components/TimelineBranchModal.tsx` | Timeline、Layer、Event管理、分岐UI |

## 今回補ったPython版との機能差

- Timelineのスライダー範囲をEventの最小・最大Timestampから自動計算し、前後に余白を設けます。Eventがない場合は `-50..50` を使用します。
- `Tear`、`Chapter`、`MajorEvent` とユーザー指定Snapshot Pointを、Event一覧でSnapshotとして表示します。
- Conflict Resolutionに `Open Diff` を追加し、本文値とGenerated Patch値を差分として確認できるようにします。

## 実行経路

- Web: Vite → `src/main.tsx` → `src/App.tsx`
- Desktop: Electron (`electron/main.cjs`) → 同じVite build output
- ビルド・テストにPython / PySide6 / `requirements.txt` は必要ありません。

## 検証

```bash
npm run test:python-migration
npm run test:all-contracts
npm run build
```

`test:python-migration` は旧Pythonソースが参照用アーカイブに隔離され、実行エントリやビルドスクリプトがPythonに依存せず、移植先のJS/TSモジュールとUI機能が存在することを検査します。機能動作そのものは既存の契約・UI・アーキテクチャテストとTypeScriptビルドでも検証します。
