# Axral Codex 開発ロードマップ (plan.md v2)

> **v2 変更点サマリ**
> - Phase 0 を「MVP1に必要な最小Schema」と「完全版Schema」に分割し、着手順序を明確化 (§16.0)
> - Schemaのマイグレーション/バージョニング方針を追加 (§18.8)
> - Explicit Syntaxのオンボーディング/発見可能性のUX方針を追加 (§4.6)
> - Confidence Scoreの算出方針（ルールベース/LLM/ハイブリッド）を明記 (§4.5.1)
> - Reality vs Knowledge の将来拡張に備えたData Model上の拡張ポイントを明記 (§7.2.1)
> - その他は元のplan.mdを踏襲

---

## 1. Concept

**Axral Codex** は、「文章を書く」という自然な創作行為を、そのまま構造化された世界・設定データへ変換する **Worldbuilding Compiler / World State Engine** である。

Axral ecosystemにおいてCodexは作品制作の上流に位置し、

> **世界を記述する → 構造化する → 観測する → 検証する → 制作へ渡す**

という一連の流れを担う。

ただし、Codexは「自然言語を完全に理解するAI」を目指さない。

**明示的に記述された構造は確実に解釈し、自然言語から得られる情報は候補・補助情報として扱う。**

この境界をCodexの基本設計原則とする。

---

# 2. Core Philosophy

## 2.1 Text First

ユーザーの主要な入力手段は文章。

Markdown、自然言語、Codex専用構文を組み合わせ、設定を自由に記述できる。

```text id="0d6vkm"
A -> B : 対立
B -> C : 所属
A -> C : 尊敬
```

---

## 2.2 Explicit when Necessary

自然言語だけですべてを確定させようとしない。

重要な設定・関係性は、Codex Syntaxによって明示できる。

```text id="lpfy4b"
[A:Character] -> [B:Location]
```

あるいは、

```text id="h2afl0"
[A:Character] -> [B:Organization] : 所属
```

のように記述する。

### 原則

> **Explicit Syntax = Deterministic**

> **Natural Language = Probabilistic / Suggestive**

この2つを明確に分離する。

---

# 3. Canonical Data Model

Editor、Canvas、Timeline、LinterなどのUIをSource of Truthにしない。

すべての情報はCanonical Data Modelに集約する。

```text id="zz6f72"
                  ┌─────────────┐
                  │    Editor   │
                  └──────┬──────┘
                         │
                         ▼
              ┌────────────────────┐
              │  Canonical Data    │
              │     Model          │
              │   Source of Truth  │
              └───────┬─────┬──────┘
                      │     │
             ┌────────┘     └────────┐
             ▼                       ▼
       ┌──────────┐            ┌──────────┐
       │  Canvas  │            │ Timeline │
       └──────────┘            └──────────┘
```

---

# 4. Parser Architecture

## 4.1 Two-tier Parser Architecture

Parserを2系統に分離する。

```text id="g0t7mb"
                    Input
                      │
             ┌────────┴────────┐
             ▼                 ▼
      Codex Syntax         Natural Language
             │                 │
             ▼                 ▼
     Primary Parser      Secondary Indexer
             │                 │
       Deterministic       Probabilistic
             │                 │
             └────────┬────────┘
                      ▼
              Candidate / AST
                      │
                      ▼
             Canonical Data
```

---

## 4.2 Primary Parser

**Primary ParserはCodex Syntaxを担当する。**

目的は「賢く推測すること」ではなく、

**明示された構造を100%再現可能な形で解釈すること。**

### 対象

* Entity declaration
* Explicit Reference
* Relation
* Event
* Timeline
* Layer
* Attributes
* Status
* Explicit Type

### 例

```text id="51v9z5"
[A:Character] -> [B:Organization] : 所属
```

Primary Parserはこれを確定情報としてCanonical Dataへ変換する。

---

# 4.3 Secondary / Background Indexer

自然言語はSecondary / Background Indexerが解析する。

```text id="zw70bf"
AはBの組織に所属していた。
```

から、

```text id="8f4pif"
Candidate:
A -> B : 所属
confidence: 0.87
```

のような候補を生成する。

---

## 4.3.1 Candidate ≠ Fact

自然言語から抽出された情報は、ユーザーが承認するまで確定情報として扱わない。

```text id="o7g3li"
Candidate Relation
       ↓
User Review
       ↓
Confirmed Relation
```

これにより、LLM/NLPの誤認識によってCanonical Dataが破壊されることを防ぐ。

---

# 4.4 Background Processing

Secondary Indexerは入力処理のクリティカルパスから外す。

```text id="o0fajp"
User Typing
     ↓
Primary Parser
     ↓
Immediate UI Update
     
     ...background...

Secondary Indexer
     ↓
Candidate Suggestions
```

ユーザーの入力レスポンスをLLM/NLP処理に依存させない。

---

# 4.5 Natural Language Confidence

候補にはConfidenceを持たせる。

```text id="h8r67g"
confidence:
  high
  medium
  low
```

あるいは内部的には0〜1の数値を持つ。

ただし、Confidenceが高いことと「確定設定」であることは同義ではない。

---

## 4.5.1 Confidence算出方針 *(v2 追加)*

Confidence Scoreの出所を早期に固定しないと、後工程（コスト・レイテンシ・精度チューニング）で身動きが取れなくなるため、方針をここで明示する。

```text id="cf001a"
Confidence Source
 ├─ Rule-based Signal
 │    (Entity Type一致 / 直前参照 / Alias一致 など)
 ├─ Statistical / Embedding Signal
 │    (類似度・共起頻度)
 └─ LLM Signal
      (曖昧参照の解決・文脈推論)
```

### 方針

* **MVP2時点ではRule-based + 軽量Embedding Signalのみ**を採用し、LLM呼び出しは行わない（レイテンシとコストを抑え、Background Processingの原則§4.4を守るため）。
* LLM Signalは**Phase 1.5後半以降のオプション拡張**として位置づけ、Rule-basedスコアとは別レイヤーのSignalとして保持する（後から重み付け・A/Bテストできるように、単一のconfidence値に混ぜ込まない）。
* 各Candidateは`confidence_breakdown`として算出根拠（どのSignalがどの値を出したか）を保持し、UI上でユーザーに「なぜこの候補が出たか」を説明可能にする。これはLinter/Ambiguity Resolutionの信頼性にも直結する。

---

# 4.6 Explicit Syntaxの発見可能性とオンボーディング *(v2 追加)*

MVP1の成功条件は「この構文を書けば、必ず正しい図になる」というユーザーの信頼だが、これは**構文を知っていること**が前提になる。非エンジニアの創作者にとって`[A:Character] -> [B:Organization] : 所属`は初見のハードルになり得るため、以下をMVP1と同時に用意する。

* **Live Preview**: Codex Syntaxを書いている最中、その場でミニGraphプレビューを表示し、「書いたら何が起きるか」を即座に見せる。
* **Slash / Auto-insert Template**: `/relation`のようなショートカットでEntity/Relation構文のテンプレートを挿入できるようにする。
* **自然文→構文への昇格導線を可視化**（§5.3の技術自体は既存設計通り。UI上でも「この文を確定構文に変換しますか？」という1クリック導線を明示する）。

この節はUI実装の詳細ではなく、**MVP1のスコープにオンボーディングUXを含める**という優先順位の明記が目的である。

---

# 5. Ambiguity Resolution

自然言語では、

* 同姓同名
* 類似用語
* 指示語
* 主語省略
* 文脈依存参照
* Entity Typeの曖昧性

が発生する。

---

## 5.1 Automatic Resolution

Parser / Indexerは以下を利用して候補を絞り込む。

* Section
* Entity Type
* 文脈
* 直前の参照
* Relation Type
* Layer
* Timeline
* Alias
* User history

確信度が十分高い場合は候補を上位表示する。

ただし、重要な設定を無断で確定しない。

---

## 5.2 Interactive Disambiguation

曖昧な参照はInline Completionで提示する。

```text id="zxj8uo"
AはBに向かった。
   ↑

B [Character]
B [Location]
B [Organization]
```

ユーザーは1キーまたはクリックで選択できる。

---

## 5.3 Explicit Resolution

ユーザーが曖昧性を確実に解消したい場合、

```text id="iq1z0p"
[A:Character]
```

のような明示指定を利用できる。

これにより、

> **曖昧な自然言語 → 明示構文**

へのシームレスな昇格を可能にする。

---

# 6. Entity Model

```text id="v0nqyk"
Entity
 ├─ id
 ├─ type
 ├─ name
 ├─ aliases[]
 ├─ layer
 ├─ attributes
 ├─ existence
 ├─ source_refs[]
 ├─ schema_version   ← (v2 追加)
 └─ metadata
```

`source_refs[]`によって、

> このEntityがどの文章・どの記述から生成されたか

を追跡可能にする。

`schema_version`は§18.8のマイグレーション方針に対応するためのフィールドで、Entity単位でどのSchema世代で作成/更新されたかを追跡する。

---

# 7. Relation Model

```text id="lnx9jt"
Relation
 ├─ id
 ├─ source
 ├─ target
 ├─ type
 ├─ status
 ├─ valid_from
 ├─ valid_to
 ├─ source_refs[]
 ├─ schema_version   ← (v2 追加)
 └─ metadata
```

---

# 7.1 Relation Status

RelationはTrue / Falseではなく、認識状態を持つ。

```text id="wq2pzi"
confirmed
hypothetical
rumor
```

### confirmed

確定した設定。

### hypothetical

仮説・未確定。

### rumor

世界内で噂として存在する情報。

Canvasでは、

```text id="6muv0f"
confirmed     ─────────
hypothetical  - - - - -
rumor         · · · · ·
```

などで視覚的に区別する。

---

# 7.2 Reality vs Knowledge

将来的に、

> 実際にはAとBは親子だが、登場人物はそれを知らない

という状態を表現できるようにする。

```text id="3b9xq4"
Reality State
Knowledge State
```

を将来的に分離可能な設計とする。

---

## 7.2.1 拡張ポイントの事前確保 *(v2 追加)*

これはPhase 3以降の機能だが、後付けでData Modelを壊さないために、**Phase 0の時点でRelationに`perspective`フィールド（デフォルト値`objective`）を予約しておく**。

```text id="7p3rvz"
Relation
 └─ perspective: "objective" (default)
             ↳ 将来的に "knowledge_of:<entity_id>" 等の値を許容する拡張点
```

実装は不要だが、フィールドとマイグレーションパスの存在だけをPhase 0のSchema設計時に確保しておくことで、Phase 3でのRelation Model全面改修を回避する。

---

# 8. Event Model

```text id="hwwa3j"
Event
 ├─ id
 ├─ timestamp
 ├─ type
 ├─ participants[]
 ├─ effects[]
 └─ metadata
```

EventはWorld Stateを変化させる。

---

# 9. World State Architecture

World StateはEvent履歴から再構築できる。

```text id="hfrh0b"
Initial State
     +
Events
     ↓
World State
```

ただし、大規模データでは毎回Initial Stateから全Eventを再生しない。

---

# 9.1 Snapshotting Strategy

Timeline Lensの高速化のため、特定時点のWorld StateをSnapshotとしてキャッシュする。

```text id="2ibpdx"
Initial
   │
Events
   │
   ▼
Snapshot A
   │
Events
   │
   ▼
Snapshot B
   │
Events
   │
   ▼
Current State
```

---

## 9.1.1 Snapshot Points

Snapshot候補：

* Tear
* Major Event
* Chapter boundary
* User-defined Key Event
* 一定数のEvent経過後

---

## 9.1.2 Timeline Query

例えばTear後のWorld Stateを表示する場合、

```text id="1u6vje"
Nearest Snapshot
      ↓
Replay remaining Events
      ↓
Target World State
```

とする。

これによりTimeline移動時の計算量を抑える。

---

## 9.1.3 Snapshot Invalidation

過去Eventが変更された場合、そのEvent以降のSnapshotを無効化する。

```text id="b50c9q"
Event 100 changed
     ↓
Invalidate
Snapshot 101
Snapshot 102
Snapshot 103
     ↓
Rebuild lazily
```

必要なSnapshotのみ再構築する。

---

# 10. Non-destructive Text Sync

CanvasからTextへの逆反映では、ユーザーの文章を破壊しない。

**Human-authored Textは不可侵。**

---

## 10.1 Generated Section

Canvas由来の変更は専用セクションへ保存する。

```markdown id="f4x6p4"
# Characters

A
B
C

AとBは幼少期からの知人である。

# Generated Relations

A -> B : 対立
B -> C : 所属
```

---

## 10.2 Patch-style Sync

既存Relationの変更はPatchとして記録可能にする。

```text id="5z1aoh"
# Generated Relations

PATCH rel_024:
  type = "協力"
```

Original Textを書き換えない。

---

# 11. Canvas ↔ Text Conflict Resolution

CanvasとEditorが同じ情報を異なる方法で変更した場合、Conflictを明示的に扱う。

---

## 11.1 Source Priority

基本原則：

```text id="j1u9i7"
Human-authored Explicit Text
          >
Generated Patch
          >
AI/NLP Candidate
```

つまり、

**人間が明示的に書いた情報を最優先する。**

---

## 11.2 Conflict Example

Original:

```text id="l5a2jg"
A -> B : 対立
```

Canvas:

```text id="j6asww"
PATCH:
A -> B : 協力
```

この場合、自動的に既存本文を変更しない。

Linterが、

```text id="5knqfw"
⚠ Conflict detected

Original:
A -> B : 対立

Generated Patch:
A -> B : 協力
```

と通知する。

---

## 11.3 Resolution UI

ユーザーに、

```text id="u9g2mg"
[Keep Text]
[Apply Canvas Change]
[Merge]
[Open Diff]
```

を提示する。

ユーザーが明示的に選択した場合のみCanonical Dataを更新する。

---

## 11.4 CRDT

将来的に複数人編集・リアルタイム共同編集が必要になった場合、CRDTなどのConflict-free同期モデルを検討する。

ただしMVPではCRDTを必須要件としない。

まずは、

**Explicit Source Priority + Patch + Diff + User Resolution**

を基本とする。

---

# 12. Large Scale Performance

数十万文字〜数千Entity〜数万Event規模を想定する。

---

## 12.1 Incremental Parsing

全文を毎回解析しない。

```text id="iqy3mt"
Document
 ├─ Section A
 ├─ Section B  ← editing
 ├─ Section C
 └─ Section D
```

変更されたSection / Paragraphのみを再解析する。

---

## 12.2 Dependency-aware Recalculation

変更されたEntityを起点として、

```text id="1o4q56"
Changed Entity
      ↓
Affected Relations
      ↓
Affected Events
      ↓
Affected World States
      ↓
Affected Lint Results
```

のみを再計算する。

---

## 12.3 Viewport Culling

Infinite Canvasでは画面外Nodeを常時フルレンダリングしない。

基本的に、

```text id="o8f30w"
Viewport
+
Selected Entity
+
N-hop Neighborhood
```

を優先描画する。

---

## 12.4 Progressive Rendering

描画優先順位：

1. Viewport内Node
2. 直接Relation
3. N-hop Node
4. 遠方Node
5. 補助情報

---

## 12.5 Lazy Loading

巨大World Graphは必要な範囲だけロードする。

```text id="76eq1s"
Project
 ├─ World
 ├─ Characters
 ├─ Organizations
 ├─ Timeline
 └─ Relations
```

各データセットを必要に応じて遅延ロードする。

---

# 13. Layer System

```text id="d2br5s"
        Su-ken
          │
       Kan-ken
          │
       An-ken
          │
       Ki-ken
```

Layer Sliderによって、

* Highlight
* Transparency
* Filtering
* Layer-specific Layout
* Layer Relations

を切り替える。

Layerは単なるCategoryではなく、**世界を観測するための次元**として扱う。

---

# 14. Timeline Lens

Timelineを移動するとWorld Stateを変更する。

```text id="0ipk1a"
                Tear
                  ↓
───────●─────────●────────────
       Before           After
```

変化対象：

* 所属
* 生死
* Relation
* Ownership
* Organization
* World State

---

# 15. Worldbuilding Linter

## 15.1 Temporal Contradiction

```text id="2g8fms"
A died in 120
A joined Organization X in 150
```

↓

```text id="2q7d8n"
⚠ A is already dead at this point.
```

---

## 15.2 Membership Contradiction

```text id="f5q09h"
A joined X : 200
A left X   : 180
```

---

## 15.3 Relation Contradiction

論理的に成立しないRelationを検出。

---

## 15.4 Missing Reference

存在しないEntityへの参照。

---

## 15.5 Duplicate Entity

同一Entityの重複定義。

---

## 15.6 Ambiguity

```text id="n4o9wm"
ℹ Unresolved Reference
```

として扱う。

曖昧性そのものをErrorにしない。

---

# 16. Development Phases

## 16.0 実装順序に関する注記 *(v2 追加)*

Phase 0を「フルスペックのSchema」として一度に作り切ろうとすると、MVP1着手までの初期コストが膨らむ。そのため、Phase 0を以下の2段階に分割して実装する。

```text id="ph0split"
Phase 0a — MVP1 Minimal Schema
 ├─ Entity Schema (最小: id, type, name, source_refs)
 ├─ Relation Schema (最小: id, source, target, type, source_refs)
 ├─ Stable ID
 └─ Serialization

Phase 0b — Full Foundation
 ├─ Event Schema
 ├─ World State
 ├─ Reference System (Alias含む)
 ├─ Layer
 ├─ Timeline
 ├─ Relation Status
 └─ schema_version / perspective 等の拡張フィールド
```

Phase 0aのみでMVP1（Explicit Text → Graph）に着手可能とし、Phase 0bはMVP3/MVP4で必要になる要素から順次実装する。これにより「Phase 0が終わるまで何も動くものがない」状態を避ける。

---

## Phase 0 — Canonical Data Foundation

### 実装

* Entity Schema
* Relation Schema
* Event Schema
* World State
* Stable ID
* Reference System
* Layer
* Timeline
* Relation Status
* Serialization
* Source References
* schema_version フィールド *(v2 追加, §18.8参照)*
* perspective 拡張ポイント *(v2 追加, §7.2.1参照)*

### Goal

すべてのUIが共通のCanonical Dataを操作できる基盤を完成させる。

実装順序は§16.0のPhase 0a / 0b分割に従う。

---

# Phase 1 — Deterministic Codex Parser

### 実装

* Markdown Parser
* Codex Syntax
* Tokenizer
* AST
* Explicit Entity Declaration
* Explicit Relation
* Explicit Event
* Stable Reference
* Syntax Highlighting
* Basic Validation
* Live Preview / Template Insertion *(v2 追加, §4.6参照)*

### Goal

**「明示的に書いた構造は、確実にデータになる」**

かつ**「その構文をユーザーが迷わず発見・習得できる」**ことをGoalに含める。

---

# Phase 1.5 — Background Semantic Indexer

### 実装

* Natural Language Extraction
* Entity Candidate Detection
* Relation Candidate Detection
* Reference Candidate Detection
* Confidence Score (Rule-based → Embedding → LLM の段階導入, §4.5.1参照)
* Ambiguity Detection
* Inline Suggestions
* User Confirmation

### Goal

**「自然文から設定候補が浮かび上がる」**

ただしPrimary Parserとは完全に分離する。

LLM Signalの導入はこのPhase後半のオプションとし、まずRule-based Confidenceのみで動くMVP2を先に成立させる。

---

# Phase 2 — Graph Canvas

### 実装

* Infinite Canvas
* Node / Edge Rendering
* Auto Layout
* Graph Editing
* Canvas → Data
* Data → Canvas
* Non-destructive Text Sync
* Generated Relations
* Patch System
* Conflict UI
* Undo / Redo

### Goal

**「書いた世界が図になる」**

---

# Phase 3 — World Dimension

### 実装

* Layer Slider
* Timeline
* Event Effects
* World State Reconstruction
* Snapshotting
* Snapshot Invalidation
* Before / After View
* Layer × Time
* Reality vs Knowledge の本実装 (§7.2.1のperspective拡張点を利用)

### Goal

**「世界を時間と階層から観測する」**

---

# Phase 4 — Worldbuilding Compiler

### 実装

* Temporal Linter
* Relation Linter
* Membership Linter
* Existence Linter
* Reference Linter
* Rule Engine
* Dependency Graph
* Contradiction Detection
* Uncertainty Handling

### Goal

**「世界観そのものを検証する」**

---

# Phase 5 — Large Scale Optimization

### 実装

* Incremental Parsing
* AST Diff
* Dependency-aware Recalculation
* Viewport Culling
* Progressive Rendering
* Lazy Loading
* Graph Clustering
* Background Workers
* Cached World State
* Snapshot Optimization

### Goal

大規模World Graphでも、入力・Canvas・Timelineのレスポンスを維持する。

---

# Phase 6 — Axral Studio Integration

Axral CodexをAxral ecosystemの上流システムとして接続する。

```text id="kq67vy"
                    Axral Codex
                         │
        ┌────────────────┼────────────────┐
        ▼                ▼                ▼
    Character          World             Lore
        │                │                │
        └────────────────┼────────────────┘
                         ▼
                   Axral Studio
                         │
                   Script / Scene
                         │
                         ▼
                    Audio / Video
```

### 実装

* Character Export
* Dialogue Export
* Scene Metadata
* Lore Export
* Script Integration
* API
* Import / Export
* Cross-reference

### 原則

**Codex = upstream**

**Studio = downstream**

---

# 17. MVP Strategy

## MVP 1 — Explicit Text → Graph

最初はAI/NLPに依存しない。

```text id="e99qiu"
[A:Character] -> [B:Organization] : 所属
```

↓

```text id="7n7y0w"
A ──所属──> B
```

### 成功条件

ユーザーが、

> 「この構文を書けば、必ず正しい図になる」

と信頼できること。

**かつ**、その構文をLive Preview / Template挿入なしに探し当てなくても迷わず使い始められること *(v2 追加, §4.6)*。

---

# MVP 2 — Natural Language Suggestions

```text id="bq9t3d"
AはBの組織に所属していた。
```

↓

```text id="w2n6c1"
Candidate:

A [Character]
   └─ 所属 → B [Organization]

[Accept] [Edit] [Ignore]
```

自然言語解析はあくまで補助機能として提供する。

Confidence算出はRule-based + 軽量Embeddingのみで開始する *(v2 追加, §4.5.1)*。

---

# MVP 3 — Structured World

追加：

* Stable ID
* Entity Editing
* Graph Editing
* Reference
* Relation Status
* Non-destructive Sync
* Conflict Detection

---

# MVP 4 — World State

追加：

* Event
* Timeline
* Layer
* World State
* Snapshot
* Temporal Linter

---

# 18. Data Integrity Principles

## 18.1 Never Destroy Human-authored Text

人間が書いた文章を自動処理によって破壊しない。

---

## 18.2 Never Guess Silently

曖昧な情報を勝手に確定しない。

---

## 18.3 Explicit Syntax Wins

明示的なCodex Syntaxを自然言語候補より優先する。

---

## 18.4 Human-authored Data Wins

人間が明示的に書いた設定は、Machine-generated Patchより優先する。

---

## 18.5 Preserve Uncertainty

仮説・噂・未確定情報をそのまま保持する。

---

## 18.6 Preserve History

変更はEvent / Patch / Revisionとして追跡可能にする。

---

## 18.7 Separate Human Intent from Machine Structure

```text id="n5zjlh"
Human-authored Text
        +
Explicit Codex Syntax
        +
Machine-generated Candidates
        +
User-approved Resolution
        +
Generated Patches
```

を論理的に分離する。

---

## 18.8 Schema Versioning & Migration *(v2 追加)*

Canonical Data ModelはSource of Truthである以上、スキーマ変更が既存プロジェクトのデータを破壊してはならない。

### 方針

* すべてのEntity / Relation / Eventは`schema_version`フィールドを持つ（§6, §7）。
* Schema変更は**破壊的変更を原則禁止**し、フィールド追加はデフォルト値付きのOptionalとする。
* 破壊的変更が避けられない場合は、Migration Scriptを「読み込み時に旧バージョンを新バージョンへ変換するAdapter」として実装し、ユーザーの元データ（Human-authored Text）自体には触れない。
* Migration実行前に必ずバックアップ／Undo可能なスナップショットを取る（§9.1のSnapshot機構を流用可能）。

この方針をPhase 0の時点で確定させることで、Phase 3〜4でのRelation/Event拡張時にデータ移行コストが破綻しないようにする。

---

# 19. Architecture Principles

Axral Codexの実装では、以下を最上位原則とする。

### 19.1 Deterministic Core

Codexの中心部分は決定論的であること。

---

### 19.2 Probabilistic Edge

AI/NLPは候補生成・補助・検索に利用する。

---

### 19.3 Human-in-the-loop

重要な曖昧性・Conflict・設定確定はユーザーが最終決定する。

---

### 19.4 Event-driven World

世界の変化をEventとして表現する。

---

### 19.5 Snapshot-assisted Reconstruction

Event Sourcingを維持しつつ、Snapshotによって高速化する。

---

### 19.6 Patch-based Synchronization

Human-authored Textを保護し、Machine-generated変更をPatchとして分離する。

---

### 19.7 Incremental Everything

可能な限り、

* Parsing
* Validation
* Rendering
* State Reconstruction
* Indexing

をIncrementalにする。

---

### 19.8 Schema Stability *(v2 追加)*

Canonical Data Modelのスキーマ変更は非破壊的であることを原則とし、拡張は常にOptional Field + Migration Adapterで行う（§18.8参照）。

---

# 20. Final Product Vision

ユーザーはCodexを「設定資料を整理するソフト」として使わない。

世界について文章を書く。

```text id="5jly0h"
AはTear以前、Bの組織に所属していた。
しかしTearの後、Bと対立するようになった。
```

Codexは自然文から候補を抽出する。

```text id="pp5g7q"
Candidate Relations

A ──所属──> B
A ──対立──> B

[Accept]
```

ユーザーが承認するとCanonical Dataへ反映される。

明示構文なら、

```text id="g0g7z1"
[A:Character] -> [B:Organization] : 所属
```

即座に確定する。

そしてTimelineを動かすと、

```text id="b0z1aw"
             BEFORE TEAR

A ───── 所属 ─────> B


                    TEAR
                     ↓


             AFTER TEAR

A ───── 対立 ─────> B
```

というWorld Stateの変化として表示される。

さらに、

```text id="rx2jvz"
⚠ Timeline contradiction
ℹ B's identity unresolved
✓ Relation transition detected
```

のように世界の整合性を検証する。

---

# 21. Product Definition

> **Axral Codexは、文章を書くことで世界を構築し、その世界を構造化し、時間と階層を越えて観測し、不確実性と矛盾を管理し、最終的に作品制作へ接続するWorldbuilding Compilerである。**

その核心は、

**「AIが勝手に設定を作ること」ではない。**

人間が書いた世界を、

**壊さず、誤魔化さず、構造化し、必要なときだけAIに補助させること。**

明示された構造には決定性を。

自然言語には柔軟性を。

曖昧性にはユーザーの選択権を。

変更には履歴を。

大規模データにはIncremental Processingを。

そして世界には、**時間と状態という概念を持たせる。**

それがAxral Codexのアーキテクチャ原則である。


---

# 22. Usability & Cross-Platform UX Roadmap (v3)

本章は、既存のCodexアーキテクチャとMVPロードマップを維持したまま、Web版・デスクトップ版の使いやすさを段階的に改善するための計画である。

実装の有無はリポジトリごとに異なる可能性があるため、着手時に現状を確認し、実装済みの項目は再実装せず検証・改善に回す。

## 22.1 Goals

- 初めて使うユーザーが、Codex Syntaxを知らなくても最初の設定データを作成できる。
- Text Editor、Graph、Timeline、Candidate、Linterが、同じCanonical Data Modelを一貫して表示・編集する。
- 編集内容・ノード配置・タイムラインイベントが、明示的に保存され、再起動後も復元される。
- 変更の取り消し・やり直しができ、誤操作による設定消失を防ぐ。
- 小規模な設定から大規模な世界設定まで、検索・絞り込み・表示性能を段階的に拡張できる。
- Web版とデスクトップ版でデータ形式・操作結果・検証ルールを一致させつつ、各環境に適したUIを提供する。

## 22.2 Design Principles

### 22.2.1 Shared Core, Platform-Specific UI

Parser、Canonical Data Model、Validation、Timeline/World Stateの意味論、保存形式を可能な限り共有する。プラットフォーム差は入力方法・画面構成・ファイルアクセス・実行環境の層で吸収する。

### 22.2.2 Safe Editing

ユーザーが書いたテキストを無断で書き換えない。Canvasからの変更は差分として示し、適用前に確認できるようにする。破壊的な操作にはUndo、Redo、確認、または復元手段を用意する。

### 22.2.3 Discoverable Syntax

Codex Syntaxを前提知識にしない。構文例、入力補完、エラー位置、修正例、クリック可能なヘルプを段階的に提供する。自然言語候補は確定データと明確に区別する。

### 22.2.4 Consistent Feedback

保存中・保存済み・未保存・競合・解析中・エラー・警告を視覚的に区別し、処理が止まっているのか、待機中なのかをユーザーが判断できるようにする。

## 22.3 Phase U0 — Cross-Platform Audit

**目的:** 実装済み機能と実際の挙動を確認し、共通課題とプラットフォーム固有課題を分ける。

- [ ] Web版・デスクトップ版の起動方法、フレームワーク、対応OS／ブラウザ、画面構成を確認する。
- [ ] 各画面（Editor、Graph、Timeline、Candidate、Linter、Save/Load）の実装状況を一覧化する。
- [ ] 同じ入力データを両版で開き、Parser結果・Entity/Relation数・警告・保存結果を比較する。
- [ ] 保存対象（本文、Canonical Data、イベント、ノード位置、表示設定）と復元可否を確認する。
- [ ] キーボード、マウス、タッチ操作、狭い画面での操作性を確認する。
- [ ] 現状のテスト・既知不具合・未実装項目を記録し、実装済み機能を重複開発しない。

**完了条件:** 共通課題／Web固有課題／デスクトップ固有課題／要調査事項を分けた監査表がある。

## 22.4 Phase U1 — Core Editing Safety

**優先度: P0**

- [ ] Undo / Redoを導入し、テキスト編集・Canvas編集・イベント編集を一貫した履歴として扱う。
- [ ] 保存状態を表示する（未保存、保存中、保存済み、保存失敗）。
- [ ] 保存失敗時に理由を表示し、入力内容を失わない復旧経路を用意する。
- [ ] TextとGraphの同期競合について、差分と適用対象を明示する。
- [ ] 大きな変更を適用する前に、変更内容・影響範囲をプレビューできるようにする。
- [ ] ノード位置などの編集補助情報について、保存するもの／再生成するものを定義する。

**完了条件:** 主要な編集をUndo/Redoでき、保存・再読み込み後に確定済みの変更が失われない。競合をユーザーが理解して解決できる。

## 22.5 Phase U2 — Onboarding & Syntax Assistance

**優先度: P0**

- [ ] 新規プロジェクト用のサンプルと空状態ガイドを用意する。
- [ ] 最初のEntity・Relationを作る短いチュートリアルを提供する。
- [ ] Codex SyntaxのクイックリファレンスをEditorから開けるようにする。
- [ ] Parserエラーに行番号・該当箇所・原因・修正例を表示する。
- [ ] Entity名・型・Layer・Relationの候補を補完候補として表示する。
- [ ] Candidateの「採用／無視」操作に、候補の根拠と対象行を表示する。
- [ ] 日本語UIを基本とし、英語ラベル・ボタン・ダイアログの表記を統一する。

**完了条件:** 初見のユーザーがサンプルを参考にEntityとRelationを追加し、エラーを自力で修正できる。

## 22.6 Phase U3 — Navigation & Information Density

**優先度: P1**

- [ ] Entity、Relation、Eventを横断する検索を追加する。
- [ ] 型・Layer・Relation Status・警告状態で絞り込めるようにする。
- [ ] 検索結果を選択したとき、Editorの該当箇所とGraphの対象ノードを同期して強調する。
- [ ] 選択中のEntity／Relationの詳細をInspectorに集約し、属性編集の導線を明確にする。
- [ ] Editor／Graph／Timeline／Inspectorの表示幅を調整・折りたたみできるようにする。
- [ ] 空状態、検索結果ゼロ、解析エラー、読み込み中の各状態を設計する。
- [ ] Graphの選択状態・ズーム・パン・フィルタを、不要な再描画で失わないようにする。

**完了条件:** Entity数が増えても、検索から対象の確認・編集まで少ない操作で到達できる。

## 22.7 Phase U4 — Timeline Persistence & Clarity

**優先度: P0（イベントが未永続化の場合）**

- [ ] Timeline Eventの保存形式とCanonical Data Modelとの関係を確定する。
- [ ] Eventの追加・編集・削除をUndo/Redo履歴に含める。
- [ ] Eventの日時・対象Entity/Relation・効果・有効範囲を一覧で確認できるようにする。
- [ ] 現在時点と変更前後のWorld Stateを視覚的に比較できるようにする。
- [ ] Layer FilterとTimelineの状態が、GraphやLinterの表示にどう影響するかを明示する。
- [ ] Eventの競合・無効な参照・時系列矛盾を、原因箇所へのリンク付きで示す。

**完了条件:** Eventを保存・再読込しても状態が再現され、Timeline操作がEditor／Graph／Linterと矛盾しない。

## 22.8 Phase U5 — Web-Specific UX

**対象:** ブラウザで実行するWeb版。実際の配信形態・技術構成はPhase U0で確認する。

- [ ] デスクトップ幅では主要パネルを並列表示し、狭い幅ではタブ／ドロワーなどに切り替える。
- [ ] タブレットでEditorとGraphを行き来しやすいレイアウトを用意する。
- [ ] スマートフォンでは閲覧・検索・軽微な編集を優先し、複雑な多画面操作を無理に詰め込まない。
- [ ] タッチ操作のターゲットサイズ、スクロール方向、ズーム／パンの競合を確認する。
- [ ] ブラウザ更新・タブ終了・ネットワーク断に備え、ローカル下書きや復旧可能な保存方式を検討する。
- [ ] 大きなGraphでメインスレッドを長時間ブロックしないよう、処理時間とメモリ使用量を計測する。
- [ ] ブラウザ内保存・サーバー保存を採用する場合、同期状態と競合時の挙動を明示する。

**完了条件:** デスクトップ／タブレット／スマートフォンの各幅で、主要な閲覧・編集フローが破綻せず、未保存データの復旧方針が明確である。

## 22.9 Phase U6 — Desktop-Specific UX

**対象:** ネイティブのデスクトップ版。実際のフレームワークとOS対応はPhase U0で確認する。

- [ ] 新規・開く・保存・別名保存・エクスポートの導線を統一する。
- [ ] 標準的なショートカット（保存、Undo/Redo、検索、選択解除）を実装し、メニューに表示する。
- [ ] ファイルの未保存変更がある状態で閉じる場合、保存／破棄／キャンセルを選べるようにする。
- [ ] ウィンドウサイズ・パネル幅・表示設定を保存し、次回起動時に復元する。
- [ ] OSのファイル選択、ドラッグ＆ドロップ、複数ウィンドウ対応の必要性を評価する。
- [ ] 大規模プロジェクトでの起動・解析・保存・Graph操作を計測し、UIフリーズを防ぐ。

**完了条件:** 日常的なファイル編集がキーボード中心でも行え、ウィンドウ再起動後に作業環境を復元できる。

## 22.10 Phase U7 — Performance & Accessibility

**優先度: P1〜P2**

- [ ] Parser、Linter、Graph描画、World State再構築の処理時間を計測する。
- [ ] 必要に応じて差分解析、増分Lint、Snapshot、キャッシュを導入する。
- [ ] GraphのViewport Cullingや可視範囲ベース描画を評価する。
- [ ] 解析中の進捗・キャンセル・完了状態を表示する。
- [ ] 色だけに依存せず、Relation StatusやLint Severityを文字・線種・アイコンでも識別できるようにする。
- [ ] キーボード操作、フォーカス順序、コントラスト、スクリーンリーダー向けラベルを確認する。
- [ ] 小・中・大規模の代表データを用意し、性能回帰テストを追加する。

**完了条件:** 代表データで性能を測定でき、主要操作が応答性を保ち、重要な状態を色以外でも識別できる。

## 22.11 Phase U8 — Cross-Platform Parity & Release Gate

- [ ] 共通フィクスチャを使って両版のParser・Canonical Data・Linter結果を比較する。
- [ ] 保存→再読込、Undo/Redo、Conflict Resolution、Timeline Eventのテストを両版で実施する。
- [ ] 画面構成は異なっても、同じ操作が同じデータ結果を生むことを確認する。
- [ ] 片方の版でしか使えない機能は、UI上で明示するか、共通対応まで非表示にする。
- [ ] 新機能は、正常系・異常系・空データ・大規模データのテストを含める。
- [ ] READMEの機能表と実装状況を同期する。

**リリース条件:**
1. データの保存・再読込で確定済みの情報が失われない。
2. Undo/Redoが主要な編集操作で一貫して動作する。
3. 同じ入力に対して両版のCanonical DataとLint結果が一致する。
4. 未保存・競合・エラーがユーザーに分かる形で表示される。
5. 主要フローを自動テストと手動チェックリストで再現できる。

## 22.12 Recommended Implementation Order

1. **U0: 監査** — 両版の実装・保存・テスト状況を確認する。
2. **U1: 編集の安全性** — 保存状態、Undo/Redo、Conflict、復旧。
3. **U2: 初心者支援** — サンプル、構文ヘルプ、エラー修正、表記統一。
4. **U4: Timeline永続化** — 未保存イベントがある場合はU1と並行して優先。
5. **U3: 検索とナビゲーション** — 大規模設定でも目的の情報に到達できるようにする。
6. **U5/U6: プラットフォーム別改善** — Webのレスポンシブ対応、Desktopの作業効率。
7. **U7: 性能・アクセシビリティ** — 計測結果に基づいて最適化する。
8. **U8: 両版の一致確認** — リリース前の回帰テストを必須にする。

### Scope Control

- 大規模な全面書き換えを最初の手段にしない。既存のCanonical Data ModelとParserを維持し、小さな変更単位で改善する。
- 監査で未実装と確認できた項目だけを実装タスク化する。
- UI改善のために決定論的Parserや既存のデータ形式を不用意に変更しない。
- AIによる自動確定を追加する場合も、ユーザー確認と元テキスト保護を維持する。
- 完了判定は「コードを書いた」ではなく、テストとユーザー操作の結果で行う。


---

# 23. U0 Cross-Platform Audit Findings (2026-10-18)

This section records repository inspection findings before implementation. These are source-level findings; no local build, automated test suite, or hands-on device test was run as part of this audit.

## 23.1 Repository roles and architecture

- `World_editor_web` contains a real browser application: React 19 + TypeScript + Vite, with `src/App.tsx` and `src/components/*`. It also retains a parallel PySide6 implementation in root-level `main.py` and `ui/*`.
- `World_editor` is the PySide6 desktop application (`main.py`, `ui/*`, `core/*`).
- The Python UI/core files inspected in both repositories share matching blob SHAs for several major modules (`ui/graph_view.py`, `ui/timeline_panel.py`, `core/models.py`, `core/events.py`); the Python `main.py` files differ slightly.
- The browser implementation has a separate TypeScript port under `src/core/*`. Therefore, “shared architecture” currently means parallel implementations, not one shared runtime core. Cross-platform parity must be protected by shared fixtures/specifications and parity tests.
- The README describes MVP1 capabilities but does not distinguish clearly enough between the browser React app and the legacy/parallel PySide6 app in the web repository. Clarify launch/build instructions and which implementation is the supported Web target.

## 23.2 Confirmed usability and data-safety findings

| Area | Browser React app | PySide6 desktop app | Priority |
|---|---|---|---|
| Main editor/graph/candidate layout | Fixed three-column layout with minimum widths (editor 280px, graph 320px, candidate 260px); narrow screens can overflow/compress rather than reflow | Three-pane QSplitter with initial sizes 440/620/320; responsive behavior is not established by source inspection | P0/P1: verify on actual target widths |
| Text persistence | Editor text is saved to localStorage automatically; manual save downloads Markdown | Open/Save dialog handles text files | P0: make persistence and save state explicit |
| Timeline event persistence | Events live in React state; they are replayed when text changes, but no localStorage serialization for events was found in the inspected App flow | Events live in WorldStateEngine memory; Save Codex Text writes only editor text | P0: events can be lost on refresh/close or when switching projects |
| Switching/opening documents | Opening a file replaces editor text but does not visibly reset/rebind the current event list; potential cross-document event contamination | Opening a file replaces editor text while the same WorldStateEngine remains alive; event/project reset behavior needs correction/confirmation | P0: isolate state per document |
| Undo/Redo | No app-level undo/redo controls or history layer found in the inspected App flow; browser textarea/editor native behavior alone is not a durable cross-panel history | No app-level Undo/Redo found in the inspected menu/core UI | P0 |
| Graph node positions | Position state is held in React component state and is not visibly serialized with text/JSON export | Positions are held in GraphView memory and are not visibly serialized with the text save | P1 |
| Layout/graph interactions | GraphView includes zoom/pan and touch gesture handling; mobile usability still needs hands-on validation | QGraphicsView supports node dragging, but only initial auto-layout is evident in source comments | P1 |
| Build/test discoverability | Vite/TypeScript build configuration and a GitHub Actions workflow exist; a root `tests/` directory was not found | No root `.github/` or `tests/` directory appeared in the inspected root listing; test setup must be verified separately | P0 for release confidence |

## 23.3 Revised implementation order

1. **U0-A — Define supported targets:** document that `World_editor_web/src` is the browser implementation and `World_editor/main.py` is the desktop implementation; clarify the extra PySide6 code retained in the Web repository.
2. **U0-B — Project-state boundary:** add a document/session model so events, ignored candidates, node positions, timeline selection and filters are bound to the active document and reset/loaded consistently on Open/New.
3. **U1 — Safe persistence:** persist Timeline Events and (where supported) graph positions in a versioned project format; make text-only export distinct from full-project save; add visible save/recovery status.
4. **U1 — Undo/Redo:** define history transactions spanning editor edits and accepted canvas/patch changes; do not treat ordinary typing as separate unbounded transactions.
5. **U0-C — Parity fixtures and tests:** create common Codex input fixtures and expected entity/relation/lint/event outputs; run equivalent tests against Python and TypeScript implementations.
6. **U5/U6 — Responsive/platform UX:** after project safety is addressed, validate mobile/tablet browser layout and desktop keyboard/file workflows.
7. **U8 — Release gate:** require successful browser production build, desktop launch/test evidence, parity tests, save/reopen tests, event isolation tests and Undo/Redo tests.

## 23.4 Acceptance criteria for the first implementation slice

- Opening or creating a document cannot accidentally retain another document's events.
- Saving and reopening a project restores its text and Timeline Events; any intentionally unpersisted UI state is clearly documented.
- A failed save/export is visible and does not silently mark the project as saved.
- Browser and desktop implementations produce equivalent Canonical Data for the same fixture.
- The Web repository's supported launch path is unambiguous.

## 24. U0-B Implementation Slice — Document Session Isolation (2026-10-18)

### Implemented on `fix/document-session-isolation`

- **Web (`src/App.tsx`):** opening a text file clears Timeline Events, selected Event, ignored candidates, Timeline mode/timestamp, layer filters and highlighted-line state. The GraphView is remounted for the new document so node positions and camera state do not carry over.
- **Desktop (`main.py`, `ui/timeline_panel.py`, `ui/graph_view.py`):** opening a text file replaces the WorldStateEngine, clears ignored candidates and cached parse state, resets Timeline controls/events, and clears the graph layout before reparsing.
- **Build validation:** added a dedicated browser CI workflow running `npm install` and `npm run build` because the existing workflow builds the retained PySide6 desktop app and does not validate the React/Vite frontend.

### Not yet completed

- This slice prevents document-to-document state leakage; it does **not** yet save or restore Timeline Events or node positions across application restarts.
- Full project persistence, dirty-state warnings, save/reopen tests and Python/TypeScript parity fixtures remain the next implementation slice.
- CI results and runtime interaction still need to be checked before this change is considered release-ready.

## 25. U1 Implementation Slice — Versioned Project Persistence (2026-10-18)

### Project format v1

Both browser and desktop implementations now define the same top-level project envelope:

- `format`: `axral-world-project`
- `schema_version`: `1`
- `text`: Codex/WorldCode source text
- `events`: serialized Timeline Event records
- `graph_positions`: entity ID to numeric `x`/`y` coordinates
- `timeline`: mode, timestamp, and visible layer names
- `ignored_candidates`: candidate ignore state (string IDs in Web; signature arrays in Desktop)

The final field is deliberately tolerant of implementation-specific candidate identity; it is not yet a shared cross-platform identity scheme.

### Implemented in this slice

- Added explicit **Save Axral Project** and **Open Axral Project** actions, separate from text-only save and Canonical Data export.
- Persisted/restored Codex text, Timeline Events, graph node positions, Timeline mode/timestamp/layer filters, and ignored-candidate state.
- Added format/version checks and user-visible errors for invalid project files.
- Added graph position import/export on Desktop and position-state handoff between the Web canvas and the project controller.

### Remaining validation and limitations

- CI/build checks and manual open-save-reopen interaction tests must pass before this is release-ready.
- Camera zoom/pan transform, selected Event, unsaved-change detection, and automatic recovery are not part of v1.
- Web and Desktop represent ignored candidates differently; the field is preserved per platform but not guaranteed to transfer semantically between them.
- This is local file persistence only; it does not add cloud sync or collaborative editing.


## 26. U1 Cross-Platform Stable Entity IDs (2026-10-18)

- Python's canonical ID rule is `ent_` + the first 12 lowercase hexadecimal characters of SHA-1 over the entity name's UTF-8 bytes.
- The browser TypeScript implementation now mirrors the same byte-level rule with a synchronous SHA-1 implementation. This keeps `stableEntityId(name)` synchronous while matching Python for Latin, Japanese, and other Unicode names.
- Shared expected examples: `A → ent_6dcd4ce23d88`, `Alice → ent_35318264c9a9`, `東京 → ent_681ee300008e`, `主人公 → ent_8f07c23f5f99`.
- This resolves entity ID mismatch for graph positions and entity references when the same names are parsed by both implementations.
- **Remaining limitation:** Relation IDs and Event IDs are still generated randomly; ignored-candidate identity also differs between Web and Desktop. This slice does not claim full semantic portability for those records. Cross-platform project save/reopen behavior and runtime UI interactions still require automated and manual verification.


# 27. U1 Cross-Platform Stable Relation IDs (2026-10-18)

Relation IDs are derived as `rel_` + SHA-1(UTF-8(`ref_key`))[:12]. `ref_key` remains `SourceName->TargetName#n`, where `n` is the zero-based occurrence for an ordered entity pair. This keeps Event effects targeting a Relation portable when a `.axral.json` project is opened on the other platform and the text is reparsed. Event IDs themselves remain persisted opaque IDs; they are not regenerated when a project is opened. Cross-platform ignored-candidate serialization and live UI round-trip testing remain follow-up work.

# 28. U1 Portable Ignored-Candidate Persistence (2026-10-18)

- `.axral.json` now serializes `ignored_candidates` as arrays `[line, source_name, target_name, rel_type]`, matching the Desktop signature contract.
- Web keeps the same signature internally instead of persisting ephemeral `cand_*` IDs; Desktop validates the four-field tuple when loading.
- This resolves cross-platform candidate-ignore identity for newly saved projects. Full interactive Web-save → Desktop-open and Desktop-save → Web-open GUI round-trip checks remain a release validation item; CI build checks alone do not prove runtime UI behavior.


# 29. Story Authoring Expansion — Web/Desktop Parity (2026-10-20)

## 29.1 Goal

Axral Codex must support not only worldbuilding and setting management, but also the planning, writing, structuring, checking, and delivery of a broad range of creative works. The goal is to let users move from a world and its facts to a complete work without forcing every genre into a graph-only workflow.

This roadmap applies equally to **World_editor_web** and **World_editor (Desktop)**. Neither platform is the reference implementation for feature scope: every user-facing feature in this section must be planned, implemented, and released for both platforms with equivalent behavior.

## 29.2 Supported Work Types

The data model should be format-neutral, with format-specific views and validation rules. Initial target types:

- **Novel / short story:** chapters, scenes, prose, dialogue, narration, notes.
- **Screenplay / stage play:** acts, scenes, character cues, dialogue, stage directions, transitions.
- **Voice drama / audio script:** dialogue, narrator lines, speaker identity, delivery notes, sound effects, music cues, timing notes.
- **Game scenario / visual novel:** scenes, dialogue, choices, conditions, flags, routes, endings.
- **TRPG / interactive scenario:** scenes, locations, NPCs, player-facing text, branches, clues, triggers, outcomes.
- **Comic / storyboard:** pages, panels, shot descriptions, dialogue, captions, visual directions.

These are progressively enabled formats, not a requirement to implement every specialized editor in the first milestone. All should share the same underlying work/scene/block model wherever possible.

## 29.3 Shared Authoring Model

Add a canonical authoring layer alongside the existing worldbuilding model. Do not make the graph or timeline the only way to author a work.

Core concepts:

- **Work:** title, format, synopsis, status, metadata.
- **Act / Chapter:** optional hierarchical containers appropriate to the format.
- **Scene:** ordered unit with location, time, purpose, participants, and links to relevant world events.
- **Block:** ordered content unit with a type such as prose, dialogue, narration, stage direction, sound cue, visual direction, or note.
- **Character / Place / Organization links:** references to existing canonical entities, not duplicated free-standing copies.
- **Choice / Condition / Flag / Route / Ending:** optional branching structures for interactive formats.
- **Thread:** foreshadowing, unresolved question, clue, promise, or continuity item with introduction and resolution references.
- **Source / Reference link:** traceable relationship between authored text and world facts/events.

Stable IDs and explicit ordering are required. Missing references should be reported as validation findings, not silently discarded.

## 29.4 Authoring UX

Provide a dedicated writing workflow in addition to the existing text-to-graph and canvas workflow:

1. Work browser / project overview.
2. Outline tree for acts, chapters, scenes, and branches.
3. Scene editor with reorderable, typed content blocks.
4. Context panel for linked characters, places, events, and relevant setting facts.
5. Optional canvas and timeline views for structural planning and continuity.
6. Format-aware preview and export views, introduced only after the shared authoring model is stable.
7. Validation panel for continuity, unresolved threads, broken links, and branching issues.

Text editing must remain direct and comfortable. Structured views supplement prose; they must not force every sentence to be expressed as a graph relation.

## 29.5 Compatibility and Data Safety — Non-Negotiable

- Do **not** casually change, replace, or refactor the existing project save/load or export processing. Those paths are currently working well and are explicitly out of scope for this feature-planning change.
- Preserve existing `.axral.json` v1 projects and their current behavior.
- Before implementation, decide and document whether authoring data belongs in a separate work document linked to a world project, or in a versioned optional extension. Do not silently change the v1 schema.
- Any future migration must be explicit, backward-compatible where possible, tested with existing fixtures, and designed so opening and saving a project does not lose unknown or newer fields.
- Keep canonical IDs, ordering, references, and serialization semantics portable between Web and Desktop.
- Do not implement a Web-only or Desktop-only authoring model.

## 29.6 Phased Delivery

### Phase A — Shared Work Structure

- Define the format-neutral Work / Act / Chapter / Scene / Block model and stable ID rules.
- Document the file/linking strategy without changing existing save/export handlers.
- Add model-level fixtures and schema validation tests that both implementations can use.
- Acceptance: the same fixture produces equivalent structured data in Web and Desktop; existing v1 fixtures remain unchanged and readable.

### Phase B — Outline and Basic Writing

- Add create, rename, reorder, and delete operations for works, chapters, scenes, and blocks.
- Support prose, dialogue, narration, directions, and notes as typed blocks.
- Add undo/redo where the platform's existing architecture supports it.
- Acceptance: a user can draft and reorder a multi-scene short story in both platforms; content and ordering survive close/reopen through the newly approved authoring persistence path.

### Phase C — Worldbuilding Integration

- Link scenes and blocks to canonical characters, locations, organizations, and events.
- Show relevant setting facts in context without copying or mutating the source facts.
- Add checks for missing references and conflicting known facts.
- Acceptance: Web and Desktop resolve the same links and report equivalent validation results for shared fixtures.

### Phase D — Format Profiles and Output Views

- Add format profiles for prose, screenplay/stage, voice drama, game/visual novel, TRPG, and storyboard.
- Define format-specific block types, preview rules, and output templates.
- Keep output generation isolated from existing world-project export paths.
- Acceptance: each implemented profile has shared golden fixtures and output tests on both platforms; unsupported block types are surfaced clearly instead of silently dropped.

### Phase E — Interactive Structure

- Add choices, conditions, flags, routes, and endings.
- Validate unreachable scenes, broken targets, missing conditions, and routes without endings.
- Acceptance: both platforms produce equivalent branch graphs and validation findings for the same test scenarios.

### Phase F — Continuity and Editorial Checks

- Track character knowledge, scene chronology, unresolved threads, foreshadowing, and contradictions against world facts.
- Distinguish hard errors from warnings and suggestions.
- Keep automatic language/AI suggestions advisory; never silently rewrite the user's text or canon.
- Acceptance: checks are deterministic for the same data and clearly explain the source and reason for each finding.

## 29.7 Web/Desktop Parity Contract

For every phase:

1. Define shared behavior and data contracts before platform-specific UI work.
2. Update both repositories in the same delivery cycle; link the corresponding PRs and commits.
3. Use common fixtures and equivalent acceptance tests wherever feasible.
4. Verify Web → Desktop and Desktop → Web opening of supported work/project data, including Unicode/Japanese text, ordering, IDs, references, and empty/optional fields.
5. Track UI differences explicitly; platform-native layout may differ, but feature availability, semantics, and outcomes must remain equivalent.
6. Do not call a feature complete until both platforms pass the shared acceptance criteria.

## 29.8 First Implementation Slice

The first implementation slice should be **Phase A plus a minimal Phase B design**, not an immediate rewrite of the parser, world-state engine, graph, timeline, or save/export paths. First settle the authoring schema, persistence boundary, and shared test fixtures. Then implement the smallest useful outline-and-writing workflow on both platforms.

Out of scope for the first slice: AI-generated full stories, automatic rewriting, a complete visual novel runtime, and a broad refactor of existing project serialization or export behavior.

# 30. Cross-Platform Project Round-Trip Release Gate (2026-10-22)

This section applies to both `World_editor_web` and `World_editor (Desktop)`. It is a validation gate, not permission to refactor the existing save/load/export handlers.

## 30.1 Confirmed Contract

- The shared `.axral.json` v1 fixture is byte-for-byte equivalent in both repositories and covers Japanese text, Event metadata/effects, graph positions, Timeline state/layer order, and ignored-candidate signatures.
- The fixture is the common baseline; each platform must preserve every field it does not explicitly own or edit.
- `.axral-story.json` remains separate from the existing world-project format.
- Existing v1 files must continue to open and save without schema changes. Invalid input must show an error and leave the currently open project intact.
- Contradiction detection/Linter findings remain advisory and non-destructive: do not delete facts or silently resolve apparent contradictions.

## 30.2 Current Validation Work

- Web PR #37 adds a UI-level open → save → reopen → save assertion over the complete fixture, plus a full-project preservation assertion after rejecting malformed input.
- Desktop PR #38 adds Qt UI open/save assertions over the same fixture, malformed-input state-preservation coverage, and preserves loaded layer order (including unknown layer names) during serialization.
- These are validation changes. Their existence alone does not establish that the PRs are merged, that current CI is green, or that actual Web-saved files have been opened in Desktop and vice versa.

## 30.3 Required Release Checks

1. Confirm the latest CI result for each corresponding PR and investigate any failing or skipped checks.
2. Verify full UI round trips on each platform: open v1 → save → reopen → save; compare the complete JSON payload, not only the text field.
3. Verify malformed/unsupported-version input does not replace or damage the currently open project.
4. Perform actual cross-platform file checks in both directions: Web-generated file → Desktop open/save, and Desktop-generated file → Web open/save. Compare all supported fields, including Unicode text, IDs/references, ordering, optional/empty values, Timeline data, graph positions, and ignored candidates.
5. Keep the known UI limitation explicit: a platform may not expose a field in its controls, but it must not silently discard that field when re-saving a file.
6. Do not mark the persistence/parity work complete until checks 1–4 have evidence recorded. A shared fixture or a successful build alone is not proof of cross-platform interoperability.

## 30.4 Platform-Specific Checks

- **Web:** run the production TypeScript/Vite build and Playwright UI project-round-trip test; confirm browser download/open behavior and recovery after an invalid file.
- **Desktop:** run Python compilation and the complete unittest suite under the supported Qt/offscreen setup; confirm native file-dialog open/save behavior and recovery after an invalid file.
- **Both:** keep project serialization changes isolated from unrelated editor, graph, Timeline, and export refactors. Any discovered mismatch should receive a narrow regression test before a fix is considered.

## 30.5 Next Safe Slice

Finish validation of the existing persistence changes first. Then add/execute the two-direction cross-platform file checks and record any field-level mismatch. Do not start the authoring-model persistence work or change the `.axral.json` v1 schema until this gate is satisfied.



# 31. Interactive Content Authoring & Runtime Expansion

## 31.1 Product Positioning

インタラクティブコンテンツ制作は独立した新製品にはせず、既存の **Axral WorldCode / WORLD Editor の Story Authoring を拡張する機能**として実装する。

製品の完成形は、次の制作フローを一つのプロジェクト内でつなぐことである。

**世界観・設定を作る → キャラクターとシーンを構成する → 選択肢・条件・分岐を設計する → 作品を再生・検証する → Web等へ出力する**

Story Authoringにはすでに Work / Chapter / Scene / Block、世界設定への参照、複数の作品形式、独立した .axral-story.json が存在する。また、Section 29 Phase Eでは Choices / Conditions / Flags / Routes / Endings が計画されている。本節はそれらを実際に再生できる作品制作機能へ発展させるための追加ロードマップであり、既存機能を重複実装するものではない。

## 31.2 Existing Features and Boundaries

次の役割を明確に分離する。

- **World Graph Canvas:** キャラクター、場所、組織、関係など、作品世界の構造を可視化する。
- **Scenario Graph:** シーン、選択肢、条件、遷移、エンディングなど、作品の進行構造を可視化する。World Graph Canvasを流用して意味を混在させない。
- **Story Authoring:** 章・シーン・台詞・地の文など、実際の作品本文を編集する正本とする。
- **Preview / Player:** 編集中の作品をプレイヤー視点で実行し、分岐と演出を確認する。
- **Worldbuilding Linter:** 既存の世界設定とシナリオの参照・時系列・人物知識などの整合性を検査する。

新規実装は既存の Story Authoring / Canonical Data Model と共通のScene ID・Entity IDを使う。Scenario Graph専用のデータをStory本文やWorld Graphのデータに重複保存しない。

## 31.3 Interactive Work Types

最初の対象を **Visual Novel / Branching Story / Interactive Dialogue** とする。後から、TRPGシナリオ、選択式教材、分岐型ナラティブ、音声ドラマへ共通モデルを拡張する。

初期対象外とするもの:

- 3Dゲームエンジンやリアルタイム3Dワールド制作
- 汎用動画編集・ベクター描画・音声波形編集
- 独自ゲームエンジンや独自スクリプト言語の大規模開発
- AIによる全編自動生成を前提にした制作フロー

これらは既存Axral製品または外部ツールの担当領域とし、WorldCodeでは素材参照・作品構成・再生統合に集中する。

## 31.4 Canonical Interactive Model

Interactive Workは既存のWork / Chapter / Scene / Blockを基礎に、以下の情報を追加する。

- **Entry Scene:** 再生開始位置。作品内で一意に指定する。
- **Scenario Node:** SceneまたはEndingに対応するノード。Graph上の位置は表示用メタデータとして保持する。
- **Choice:** 表示ラベル、遷移先Scene、表示条件、選択時のEffectsを持つ。
- **Flag / Variable:** 分岐に利用する作品内変数。型、初期値、スコープを定義する。
- **Condition:** ChoiceやSceneの到達条件。型付きの式ツリーとして保持する。
- **Effect:** Choice選択・Scene開始終了時にFlagを更新する決定論的操作。
- **Ending:** 到達可能な終端状態。タイトル、本文、ルート識別子を必要に応じて持つ。
- **Presentation Cue:** 背景、立ち絵、表情、BGM、効果音、音声、画面遷移などの演出指示。
- **Asset Reference:** 画像・音声・動画等を作品内の相対パスまたは安定IDで参照する。ファイル本体をJSONへ埋め込まない。

Choiceは既存Sceneへ参照で接続する。Scene本文は一か所だけを正本とし、Scenario Graph側へコピーしない。ノードの座標や折りたたみ状態などのUI情報と、作品の意味・進行に関する情報を分けて保存する。

### 31.4.1 Safe Condition and Effect Evaluation

- 条件はJSON等で表現する型付きASTとし、任意JavaScriptや文字列コードを実行しない。
- 初期演算子は eq / neq / gt / gte / lt / lte / contains / all / any / not を基本とする。
- Effectは set / increment / append など、許可された操作だけを実行する。
- 未定義Flag、型不一致、無効な遷移先は実行時に黙って無視せず、編集画面と検証結果に明示する。
- 同じ初期状態と同じ選択履歴に対して、同じ結果になる決定論的Runtimeとする。
- 将来World Stateを条件に利用する場合も、World Graphの確定情報を直接変更しない読み取り専用参照に限定する。

## 31.5 Scenario Graph Editor

Story Authoringに専用のScenario Graphビューを追加する。

必要機能:

1. Scene / Entry / Choice / Endingノードの配置、接続、複製、削除。
2. Choiceラベルと遷移先の編集。
3. 条件付きChoiceの表示・編集。
4. Choice実行時のFlag更新設定。
5. 未接続ノード、未定義参照、到達不能Scene、Endingへ到達しないルートの視覚的表示。
6. GraphからScene Editorへ移動し、本文の編集結果を即時反映。
7. 大規模シナリオ向けのズーム、検索、選択範囲、ノード折りたたみ。

Graphは文章編集の代わりではなく、作品全体の進行を理解する補助ビューとする。本文を編集しやすいOutline / Scene Editorを常に残す。

## 31.6 Dialogue and Presentation Studio

Scene内のBlockを拡張し、会話・視覚・音響の演出を記述できるようにする。

初期対応:

- Dialogue: 話者ID、本文、話者名表示、立ち絵参照、表情参照、音声参照。
- Narration / Prose: 地の文、ナレーション、表示スタイル。
- Visual Cue: 背景・立ち絵の表示、位置、レイヤー、表示切替。
- Audio Cue: BGM開始・停止・切替、効果音、音声再生。
- Transition / Wait: 画面切替、簡易フェード、待機等の基本演出。
- Direction / Note: 制作メモ、演出指示。プレイヤーに出すかどうかを明示する。

高度な画像編集や音声編集機能は内蔵しない。素材を作る作業はAxral InkVector、VO-SE、VO-SE-cut-studio等で行い、WorldCodeはそれらの成果物を安定したAsset Referenceで取り込む。

### 31.6.1 Asset Management

- 作品内の assets/ 等に素材を整理できる構成を用意する。
- 相対パスまたは安定Asset IDで参照し、絶対パスや端末固有パスを作品データの正本にしない。
- 素材の欠落、対応外形式、重複参照を検出する。
- 外部アプリで素材を差し替えても、参照IDを維持できる設計を優先する。
- 初期段階ではローカルファイルを正本とし、サーバーやAxral独自クラウドを必須にしない。

## 31.7 Preview Player and Debugger

編集画面内に、プレイヤーと同じRuntimeを使うPreviewを実装する。

必要機能:

- Entry Sceneからの再生、選択肢の表示と選択、条件不成立Choiceの非表示または無効表示。
- Flag / Variableの更新とScene遷移。
- Endingへの到達とルート再生。
- 再生停止、最初から再生、前回の選択地点への復帰。
- Debug Viewで現在Scene、選択履歴、Flag値、遷移理由を確認。
- 任意Sceneからのテスト開始と、Flag初期値の一時変更。
- 編集データの保存状態とPreview状態を分離し、Preview実行が作品データを破壊しない。

RuntimeはWebとElectron Desktopで共有し、プラットフォームごとに異なる条件評価や遷移結果を持たせない。

## 31.8 Scenario Validation

既存Linterの結果と区別しつつ、Scenario Graph / Runtime向けの決定論的検査を追加する。

- Entry Sceneが未設定、または存在しない。
- 遷移先Scene・Endingが存在しない。
- Entryから到達できないScene / Endingがある。
- Endingへ到達できないルート、選択不能なChoiceがある。
- 条件式が常に偽、または変数の型・参照が不正。
- 未定義Flag、未初期化値、無効なEffectがある。
- ループが存在し、脱出条件・終了方法がない。
- どの条件でも選択肢が残らず進行不能になるSceneがある。
- 素材参照が欠落している。
- 本文内のCharacter / Place参照がWorld Canonical Modelに存在しない、または整合性上の警告がある。

検査結果はError / Warning / Suggestionに分類する。ループ自体は物語上正当な場合があるため、存在だけでエラーにせず、無限進行不能・脱出不能などの具体的問題を検査する。

## 31.9 Versioned Story Format and Compatibility

既存 .axral.json v1 と .axral-story.json v1 の互換性を壊さない。

- .axral.json v1のWorld Project Codec、保存・読込・出力処理は本機能のために変更しない。
- .axral-story.json v1は引き続き読み込める状態を維持する。
- Interactive ModelはStory Formatの新しいSchema Versionで追加する。v1データを暗黙に上書きせず、明示的な移行・バックアップ・検証を経てv2として保存する。
- v1で未対応のフィールドや未知の将来フィールドを読み込み時・保存時に黙って削除しない。
- Schema Migrationは純粋関数として実装し、同じ入力に同じ出力を返す。
- v1 / v2のfixture、migration、serialize → parse → serializeの往復テストを用意する。
- Web / Electron Desktopは同じCodec・Runtime・Validationを共有する。

現行 World_editor_web はReact / TypeScriptアプリをWebとElectron Desktopで共有する構成である。新規のインタラクティブ制作機能はこの共通実装を正本とする。旧PySide6参照コードへ別実装を追加して二重管理しない。

## 31.10 Export and Distribution

最初の配布先は、サーバーなしでも動く静的Web作品とする。

- **Web Player Bundle:** HTML / CSS / JavaScript / Story Data / Assetsをまとめた静的出力。
- **Offline Bundle:** 必要素材を含むZIP等の自己完結パッケージ。ネット接続なしで再生できる。
- **Project Package:** 編集可能なStoryデータと素材を含む、再編集用パッケージ。
- **Preview:** 編集中に使うRuntimeを出力作品でも共有し、Previewと公開結果の挙動差を防ぐ。

出力にはRuntimeとSchemaのバージョン、Asset Manifest、Entry Scene、必要素材一覧を含める。外部通信やAxralサーバーを前提にせず、ローカルまたは一般的な静的ホスティングで配布できる形にする。

## 31.11 Axral Product Integration

連携はファイル形式・Asset Reference・明示的なImport/Exportを中心に始める。

- **Axral InkVector:** 背景、立ち絵、UI素材、アイコン等をSVG / PNG等で取り込む。
- **VO-SE vocal:** キャラクター音声を音声Assetとして参照し、話者IDと音声ファイルの対応を維持する。
- **VO-SE-cut-studio:** カットシーンや動画素材を参照し、必要に応じて動画・音声ファイルをScene内で再生する。
- **World Graph:** Character / Location / EventのCanonical IDを参照し、設定の二重登録を避ける。

最初から各アプリへの常時接続・独自プラグイン基盤・同期サーバーは要求しない。共通Asset Manifestと安定IDの契約を先に定義する。

## 31.12 Phased Implementation Order

### Phase I0 — Contract and Schema

- 現行Story Authoring / .axral-story.json v1の挙動とテストを棚卸しする。
- v2のInteractive Model、Choice / Flag / Condition / Effect / Asset Referenceを定義する。
- v1 → v2の明示Migration、既存ファイルのバックアップ、未知フィールド保持を設計する。
- 既存World Project v1に変更がないことをfixtureで固定する。

**Acceptance:** v1の読み込み・保存互換を維持し、v2のCodecとMigrationがWeb / Desktop共通テストを通る。

### Phase I1 — Scenario Graph Authoring

- Scenario Graphの表示・編集を追加する。
- SceneとChoiceを安定IDで接続する。
- EntryとEndingを設定する。
- GraphとOutline / Scene Editorの双方向ナビゲーションを実装する。

**Acceptance:** 分岐を含むStory FixtureをGraphで編集し、保存・再読込してすべての接続・順序・座標が保持される。

### Phase I2 — Deterministic Runtime and Preview

- 条件評価・Flag更新・Scene遷移の共通Runtimeを実装する。
- Preview Playerと再生状態の分離を実装する。
- 再生Debug Viewを追加する。

**Acceptance:** 同一FixtureをWeb / Electron Desktopで再生し、選択可能Choice、Flag、遷移履歴、Endingが一致する。

### Phase I3 — Dialogue and Presentation

- Dialogueの話者・立ち絵・表情・音声参照を追加する。
- Visual Cue / Audio Cue / Transitionを追加する。
- Asset管理、欠落参照検査を追加する。

**Acceptance:** 日本語台詞、複数キャラクター、背景・立ち絵・音声を含む作品が両環境で同じ順序・状態で再生できる。

### Phase I4 — Validation and Export

- 到達可能性、進行不能、Ending、条件、Flag、素材参照の検査を追加する。
- 静的Web Player BundleとOffline Bundleを出力する。
- 出力された作品をネットワーク接続なしで再生するテストを追加する。

**Acceptance:** 編集データと出力作品で分岐結果が一致し、素材を含むBundle単体で動作する。

### Phase I5 — Axral Asset Workflow

- InkVector / VO-SE / Cut Studio向けImport・Export契約を追加する。
- Asset Manifestと安定IDの往復を検証する。
- 外部素材の更新・欠落・移動に対する回復導線を整える。

**Acceptance:** 3製品の成果物をWorldCode作品へ取り込み、参照が再起動・別端末への移動後も保持される。

## 31.13 Test and Release Gates

- Story v1 / v2 golden fixtures、Migration fixtures、未知フィールド保持テスト。
- Scenario Graphの安定ID、分岐接続、到達可能性、ループ検査の単体テスト。
- Condition / Effect Runtimeの決定論的テストと不正入力テスト。
- PreviewとExport Playerの同一入力・同一選択履歴での結果比較。
- Web → Electron Desktop → Webの作品ファイル往復テスト。
- 日本語・絵文字・空フィールド・大きなAsset Manifest・欠落素材のテスト。
- 静的出力をネットワーク遮断状態で開くOffline再生テスト。
- 既存 .axral.json v1、Graph、Timeline、Candidate Review、既存Story v1の回帰テスト。

すべての実装フェーズで、既存のWorld Project保存・読込・出力と現在のStory Authoringを回帰テストする。CIの成功だけで実機Web / Desktop再生やオフライン配布を完了扱いにしない。

## 31.14 First Implementation Slice and Non-Goals

最初の実装は **Phase I0のSchema / Codec / Migration / Test Fixtures** に限定する。最初からPlayer、演出UI、Asset管理を同時に作らない。

第1実装スライスの対象:

1. 現行Story v1契約の固定と回帰テスト。
2. Interactive Story v2の最小Schema。
3. Entry Scene、Scene Node、Choice、Flag、Condition、EffectのCodec。
4. v1からv2への明示Migrationとバックアップ方針。
5. Web / Electron Desktop共通のContract Test。

第1スライスの対象外:

- .axral.json v1の変更。
- 既存World Graph Canvasの置き換え。
- 新しい独立クリエイティブソフトの作成。
- 汎用画像・動画・音声編集機能。
- 任意JavaScript実行、独自スクリプト言語、サーバー必須機能。
- AI利用を必須とする機能。

**最終目標:** Axral WorldCodeを「世界観・設定を構築するツール」から、「世界観を構築し、その世界を使った分岐型作品を制作・再生・配布できる統合制作環境」へ拡張する。


# 32. Delivery Scope — First Implementation to Final Product

この節は、Section 31の詳細仕様を実装チームが段階的に実行できるように、「今回着手する範囲」と「最終製品までに必ず実装する範囲」を分けて明示する。**今回のPRで全機能を一度に実装しない。** 各フェーズを独立したPR / 検証単位にし、前フェーズのAcceptance Criteriaを満たしてから次へ進む。

## 32.1 Immediate Scope — Implement Now (Phase I0)

今回の実装対象は、インタラクティブ作品を安全に保存・移行できる共通データ基盤に限定する。

### A. Existing Contract Audit

- Story Authoringの既存Work / Chapter / Scene / Blockモデルを調査する。
- 現行 .axral-story.json v1 の実際のCodec・保存・読込・編集経路を確認する。
- 既存Story v1の代表的なfixtureを作成し、現在の挙動を回帰テストで固定する。
- 既存World Project .axral.json v1のCodecと保存形式を変更しないことをテストで保証する。

### B. Interactive Story v2 Schema

- Story format versionを明示する。
- Entry Sceneを定義する。
- Scene / Endingの安定IDを定義する。
- Choice（label、target、optional condition、effects）を定義する。
- Flag / Variable（ID、型、初期値）を定義する。
- Conditionを型付きJSON ASTで定義する。
- Effectを許可された操作のUnionとして定義する。
- Graph layout等の編集UIメタデータを作品進行データと分離する。
- 既存Storyモデルと重複する本文・Scene内容を二重保存しない。

### C. Codec and Validation

- v2 parse / serialize Codec。
- 必須項目・ID・参照・型の検証。
- 未知フィールドを保持できる範囲で保持し、破壊的な正規化をしない。
- Condition / Effectの許可演算子と不正値を検証する。
- parse → serialize → parseの往復安定性を保証する。

### D. Explicit Migration

- v1を読み込んだだけでは自動的にv2へ書き換えない。
- v1 → v2移行関数を純粋関数として用意する。
- 移行前データのバックアップと移行結果の検証手順を定義する。
- 移行できないデータは理由を返し、元ファイルを保持する。
- 移行後も既存Story v1を読み込める状態を維持する。

### E. Shared Contract Tests

- Web / Electron Desktop共通のCodec・Schemaテスト。
- Story v1回帰fixture。
- Story v2最小fixture。
- Migration前後のfixture。
- 不正参照、重複ID、型不一致、未知フィールドのテスト。
- World Project v1の保存・読込・書き出しに差分がないことを検証する。

**Phase I0 Done Definition:** v1互換を維持したままv2データを安全に保存・読込でき、明示移行と共通Contract Testが通る。Scenario Graph UI、Player、演出機能はこのフェーズに含めない。

## 32.2 Complete Product Scope — Required Before Final Release

最終的には以下すべてを実装する。これはPhase I0の完了後に順番に実施する機能であり、今回の実装範囲ではない。

### Phase I1 — Scenario Graph Editor

- Story Authoring内にScenario Graph専用ビューを追加。
- Entry / Scene / Choice / Endingノードの作成・編集・削除・複製。
- Choiceの接続先、表示ラベル、条件、Effectの編集。
- Graph上のノード配置・ズーム・パン・検索・折りたたみ。
- Graphから対応Sceneの本文編集へ移動できること。
- Outline / Scene EditorとGraphの編集内容が同期すること。
- 到達不能ノード、未接続Choice、未定義参照を可視化すること。
- World Graph Canvasとは別のデータ領域・操作体系として実装すること。

**完了条件:** 分岐作品をGraphとScene Editorの両方から編集し、保存・再読込後も内容と接続が完全に保持される。

### Phase I2 — Interactive Runtime and Preview Player

- Entry Sceneからの再生。
- Choiceの条件評価と表示制御。
- Choice選択時のFlag / Variable更新。
- Scene遷移とEnding到達。
- 再生停止・再スタート・任意Sceneからのテスト再生。
- 選択履歴と現在の状態を保持するRuntime。
- 現在Scene、Flag値、遷移履歴、遷移理由を表示するDebug View。
- Preview状態を編集データから分離し、プレビューで元データを変更しない。
- Web / Desktopで同じRuntimeを利用する。

**完了条件:** 同一Story Fixtureと同一選択履歴で、WebとDesktopの再生結果・Flag値・Endingが一致する。

### Phase I3 — Dialogue, Visual and Audio Presentation

- Dialogue Block（話者、本文、表示名）。
- Character Portrait（立ち絵、表示位置、レイヤー）。
- Expression（表情差分の切替）。
- Background（背景画像の表示・切替）。
- Narration / Prose（地の文）。
- Voice Cue（台詞に紐づく音声再生）。
- BGM（再生・停止・切替）。
- Sound Effect（効果音再生）。
- Transition（基本フェード・画面切替）。
- Wait / Pause（表示・演出待ち）。
- Direction / Note（制作メモとプレイヤー表示内容を区別）。
- 欠落素材・非対応形式の検出。

汎用画像編集・音声編集・動画編集機能は作らない。素材制作はAxral InkVector / VO-SE / VO-SE-cut-studio等に任せる。

**完了条件:** 背景・複数キャラクター・表情・台詞・音声・BGMを含むサンプル作品がWeb / Desktopで同様に再生できる。

### Phase I4 — Validation, Export and Distribution

- Entry未設定・無効な遷移先の検査。
- 到達不能Scene / Endingの検査。
- 選択肢がなく進行不能になるSceneの検査。
- Endingへ到達できないルートの検査。
- Condition / Flag / Effectの型・参照検査。
- ループの脱出可能性の検査。
- 欠落Assetの検査。
- Error / Warning / Suggestionの分類と該当箇所へのナビゲーション。
- 静的Web Player Bundleの出力。
- 全素材を含むOffline Bundle（ZIP等）の出力。
- 編集可能なProject Packageの出力。
- PreviewとExportで同一Runtimeを使う。
- サーバーなし・ネット接続なしで作品を再生できること。

**完了条件:** 出力したWeb / Offline作品が編集時Previewと同じ分岐結果を返し、オフライン環境でも単体再生できる。

### Phase I5 — Axral Product Asset Integration

- 共通Asset Manifestと安定Asset ID。
- InkVectorからSVG / PNG等の背景・立ち絵・UI素材を取り込む。
- VO-SEから生成したキャラクター音声を台詞Assetとして参照する。
- Cut Studioのカットシーン・動画・音声素材を作品に配置する。
- World GraphのCharacter / Location / EventをCanonical IDで参照する。
- 素材の移動・差し替え・欠落時に参照を修復する導線。
- 外部アプリとの連携はまずImport / Exportとファイル契約で実現する。常時接続やクラウドサーバーを必須にしない。

**完了条件:** Axral各製品で制作した素材をWorldCode作品へ取り込み、プロジェクトを移動・再起動しても参照が維持される。

## 32.3 Final Product Acceptance

最終リリースは以下をすべて満たした場合に限る。

1. 世界観・キャラクター・場所・設定を既存World Graphで管理できる。
2. Story Authoringで章・シーン・台詞・地の文を編集できる。
3. Scenario Graphで分岐・条件・Flag・Endingを視覚的に構築できる。
4. Preview Playerで作品を最初から最後までプレイできる。
5. Dialogue / Portrait / Expression / Background / Voice / BGM / SE等の基本演出が動作する。
6. シナリオの進行不能・参照切れ・条件ミスを検査できる。
7. Web作品・Offline作品・編集用Projectを出力できる。
8. Web / Electron Desktop間で編集・保存・再生結果が一致する。
9. 既存 .axral.json v1とStory v1の互換性が維持される。
10. InkVector / VO-SE / Cut Studioの素材を共通Asset契約で利用できる。
11. サーバー・独自AI・有料クラウドを使わなくても中核制作・再生・出力ができる。
12. 主要機能に自動テストがあり、CIと実機確認の両方を通過する。

## 32.4 Explicit Non-Goals

- 新しい独立クリエイティブソフトを別リポジトリで作らない。
- InkVector / Cut Studio / VO-SEの編集機能をWorldCode内に再実装しない。
- World Graph CanvasをScenario Graphに置き換えない。
- 3Dゲームエンジン、汎用ゲーム制作エンジン、リアルタイム3D機能は今回の最終目標に含めない。
- 任意JavaScriptや任意コードの実行を作品データに許可しない。
- サーバー・Axral独自AI・Axralアカウントを必須にしない。
- Phase I0のPRにPhase I1〜I5の未実装UIや機能を混在させない。

## 32.5 Execution Rule

実装順序は **I0 → I1 → I2 → I3 → I4 → I5** とする。各フェーズで、対象機能の実装、単体テスト、統合テスト、Web / Desktop確認、既存機能の回帰テストを完了させる。各フェーズのAcceptance Criteriaを満たした後に次フェーズへ進む。大規模な一括実装より、レビュー・CI・回帰確認可能な小さなPRに分割する。
