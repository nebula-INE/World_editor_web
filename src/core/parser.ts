/**
 * Axral Codex - Primary Parser (Phase 1 / Phase 2: Deterministic Codex Parser + Patch)
 * Ported faithfully from Python desktop version.
 */

import { isValidLayer, LAYER_HIERARCHY, SourceRef, WorldModel } from './models';

// [名前:型] または [名前:型:Layer]
const _ENTITY_DECL_RE = /^\[([^\]:]+):([^\]:]+)(?::([^\]]+))?\]$/;

// [A:型] -> [B:型] : 関係   （関係名は省略可、末尾に [secret] や [t:0..10] を付与可）
const _EXPLICIT_RELATION_RE = /^\[([^\]:]+):([^\]]+)\]\s*->\s*\[([^\]:]+):([^\]]+)\](?:\s*:\s*(.+))?$/;

// A -> B : 関係  （型指定なしのshorthand。関係名は必須）
const _SHORTHAND_RELATION_RE = /^([^\[\]:>]+?)\s*->\s*([^\[\]:>]+?)\s*:\s*(.+)$/;

// PATCH SourceName->TargetName#0:
const _PATCH_HEADING_RE = /^PATCH\s+(.+?)\s*:$/;

// key = "value"  [# was: "was_value"]
const _PATCH_FIELD_RE = /^([A-Za-z_]+)\s*=\s*"([^"]*)"(?:\s*#\s*was:\s*"([^"]*)")?\s*$/;

// Deterministic Directives (Backward-compatible extensions)
// @attr Name.key = value
const _ATTR_DIRECTIVE_RE = /^@attr\s+([^\.\s]+)\.([A-Za-z0-9_\u3000-\u9FFF-]+)\s*=\s*(.+)$/;
// @loc Name @ Location
const _LOC_DIRECTIVE_RE = /^@loc\s+([^@]+?)\s*@\s*(.+)$/;
// @alias Name : alias1, alias2
const _ALIAS_DIRECTIVE_RE = /^@alias\s+([^:]+?)\s*:\s*(.+)$/;
// @secret SecretKey : keyword1, keyword2 / summary
const _SECRET_DIRECTIVE_RE = /^@secret\s+([^:]+?)\s*:\s*(.+)$/;
// @know EntityName : SecretKey1, SecretKey2
const _KNOW_DIRECTIVE_RE = /^@know\s+([^:]+?)\s*:\s*(.+)$/;

export interface ParseIssue {
  line: number;
  message: string;
}

export interface NaturalLine {
  line: number;
  text: string;
}

export interface PatchConflict {
  ref_key: string;
  field: string;
  line: number;
  text_value: string;
  patch_value: string;
  expected_was: string;
}

export interface SecretDeclaration {
  id: string;
  title: string;
  keywords: string[];
  line: number;
  sourceName?: string;
  targetName?: string;
  relType?: string;
}

export interface KnowledgeAssignment {
  entityName: string;
  secretId: string;
  line: number;
}

export interface ParseResult {
  model: WorldModel;
  issues: ParseIssue[];
  natural_lines: NaturalLine[];
  patch_conflicts: PatchConflict[];
  secrets?: SecretDeclaration[];
  initial_knowledge?: KnowledgeAssignment[];
}

function parseRelationTypeAndQualifiers(rawType: string): {
  relType: string;
  status?: string;
  perspective?: string;
  secretKey?: string;
  validFrom?: string;
  validTo?: string;
} {
  let working = rawType.trim();
  let status: string | undefined;
  let perspective: string | undefined;
  let secretKey: string | undefined;
  let validFrom: string | undefined;
  let validTo: string | undefined;

  const tagRegex = /\[([^\]]+)\]/g;
  const tags: string[] = [];
  working = working.replace(tagRegex, (_full, inner) => {
    tags.push(String(inner).trim());
    return '';
  }).trim();

  for (const tag of tags) {
    const lower = tag.toLowerCase();
    if (lower === 'secret' || lower === '秘密') {
      perspective = 'secret';
    } else if (lower.startsWith('secret:') || lower.startsWith('秘密:')) {
      const key = tag.slice(tag.indexOf(':') + 1).trim();
      perspective = key ? `secret:${key}` : 'secret';
      secretKey = key || undefined;
    } else if (lower === 'rumor' || lower === '噂') {
      status = 'rumor';
    } else if (lower === 'hypothetical' || lower === '仮説') {
      status = 'hypothetical';
    } else if (lower === 'confirmed' || lower === '確定') {
      status = 'confirmed';
    } else if (lower.startsWith('t:')) {
      const range = tag.slice(2).trim();
      const parts = range.split('..');
      if (parts.length === 2) {
        if (parts[0].trim()) validFrom = parts[0].trim();
        if (parts[1].trim()) validTo = parts[1].trim();
      }
    } else {
      // Support comma-separated from: X, to: Y
      for (const part of tag.split(',')) {
        const kv = part.split(':');
        if (kv.length === 2) {
          const k = kv[0].trim().toLowerCase();
          const v = kv[1].trim();
          if (k === 'from' || k === 'valid_from') validFrom = v;
          if (k === 'to' || k === 'valid_to') validTo = v;
          if (k === 'status') status = v;
          if (k === 'perspective') perspective = v;
        }
      }
    }
  }

  return {
    relType: working || '関連',
    status,
    perspective,
    secretKey,
    validFrom,
    validTo,
  };
}

export function extractRelationType(line: string): string | null {
  const trimmed = line.trim();
  const em = _EXPLICIT_RELATION_RE.exec(trimmed);
  if (em) {
    return parseRelationTypeAndQualifiers(em[5] || '').relType;
  }
  const sm = _SHORTHAND_RELATION_RE.exec(trimmed);
  if (sm) {
    return parseRelationTypeAndQualifiers(sm[3]).relType;
  }
  return null;
}

export interface ParsedRelationQualifiers {
  relType: string;
  status?: string;
  perspective?: string;
  secretKey?: string;
  validFrom?: string;
  validTo?: string;
}

export type NormalLineToken =
  | { kind: 'empty' }
  | { kind: 'comment' }
  | { kind: 'patch_heading'; refKey: string }
  | { kind: 'attr_directive'; entityName: string; key: string; val: string }
  | { kind: 'loc_directive'; entityName: string; locName: string }
  | { kind: 'alias_directive'; entityName: string; aliases: string[] }
  | { kind: 'secret_directive'; key: string; keywords: string[] }
  | { kind: 'know_directive'; entityName: string; secretKeys: string[] }
  | { kind: 'entity_decl'; name: string; declaredType: string; layer: string | null }
  | {
      kind: 'explicit_relation';
      sourceName: string;
      sourceType: string;
      targetName: string;
      targetType: string;
      parsedRel: ParsedRelationQualifiers;
    }
  | {
      kind: 'shorthand_relation';
      sourceName: string;
      targetName: string;
      parsedRel: ParsedRelationQualifiers;
    }
  | { kind: 'natural'; text: string };

export interface PatchFieldToken {
  key: string;
  val: string;
  was: string | null;
}

export interface CachedLineTokens {
  normal: NormalLineToken;
  patchField: PatchFieldToken | null;
}

export interface ParserExecutionState {
  model: WorldModel;
  issues: ParseIssue[];
  natural_lines: NaturalLine[];
  secrets: SecretDeclaration[];
  initial_knowledge: KnowledgeAssignment[];
  pending_patches: Record<string, Record<string, [string, string | null]>>;
  pending_patch_lines: Record<string, number>;
  in_patch_block: boolean;
  current_patch_ref: string | null;
}

export function createInitialParserState(): ParserExecutionState {
  return {
    model: new WorldModel(),
    issues: [],
    natural_lines: [],
    secrets: [],
    initial_knowledge: [],
    pending_patches: {},
    pending_patch_lines: {},
    in_patch_block: false,
    current_patch_ref: null,
  };
}

export function parseRawLineTokens(rawLine: string): CachedLineTokens {
  const line = rawLine.trim();
  if (!line) {
    return { normal: { kind: 'empty' }, patchField: null };
  }

  let patchField: PatchFieldToken | null = null;
  const fm = _PATCH_FIELD_RE.exec(line);
  if (fm) {
    patchField = {
      key: fm[1],
      val: fm[2],
      was: fm[3] ?? null,
    };
  }

  if (line.startsWith("#") || line.startsWith("```")) {
    return { normal: { kind: 'comment' }, patchField };
  }

  const pm = _PATCH_HEADING_RE.exec(line);
  if (pm) {
    return { normal: { kind: 'patch_heading', refKey: pm[1].trim() }, patchField };
  }

  const attrM = _ATTR_DIRECTIVE_RE.exec(line);
  if (attrM) {
    return {
      normal: {
        kind: 'attr_directive',
        entityName: attrM[1].trim(),
        key: attrM[2].trim(),
        val: attrM[3].trim().replace(/^"(.*)"$/, '$1'),
      },
      patchField,
    };
  }

  const locM = _LOC_DIRECTIVE_RE.exec(line);
  if (locM) {
    return {
      normal: {
        kind: 'loc_directive',
        entityName: locM[1].trim(),
        locName: locM[2].trim(),
      },
      patchField,
    };
  }

  const aliasM = _ALIAS_DIRECTIVE_RE.exec(line);
  if (aliasM) {
    return {
      normal: {
        kind: 'alias_directive',
        entityName: aliasM[1].trim(),
        aliases: aliasM[2].split(/[,、]/).map(s => s.trim()).filter(Boolean),
      },
      patchField,
    };
  }

  const secM = _SECRET_DIRECTIVE_RE.exec(line);
  if (secM) {
    const key = secM[1].trim();
    const rawKeywords = secM[2].split(/[,、/／]/).map(s => s.trim()).filter(Boolean);
    return {
      normal: {
        kind: 'secret_directive',
        key,
        keywords: rawKeywords.length > 0 ? rawKeywords : [key],
      },
      patchField,
    };
  }

  const knowM = _KNOW_DIRECTIVE_RE.exec(line);
  if (knowM) {
    return {
      normal: {
        kind: 'know_directive',
        entityName: knowM[1].trim(),
        secretKeys: knowM[2].split(/[,、]/).map(s => s.trim()).filter(Boolean),
      },
      patchField,
    };
  }

  const edm = _ENTITY_DECL_RE.exec(line);
  if (edm) {
    return {
      normal: {
        kind: 'entity_decl',
        name: edm[1].trim(),
        declaredType: edm[2].trim(),
        layer: (edm[3] || "").trim() || null,
      },
      patchField,
    };
  }

  const erm = _EXPLICIT_RELATION_RE.exec(line);
  if (erm) {
    return {
      normal: {
        kind: 'explicit_relation',
        sourceName: erm[1].trim(),
        sourceType: erm[2].trim(),
        targetName: erm[3].trim(),
        targetType: erm[4].trim(),
        parsedRel: parseRelationTypeAndQualifiers(erm[5] || ""),
      },
      patchField,
    };
  }

  const srm = _SHORTHAND_RELATION_RE.exec(line);
  if (srm) {
    return {
      normal: {
        kind: 'shorthand_relation',
        sourceName: srm[1].trim(),
        targetName: srm[2].trim(),
        parsedRel: parseRelationTypeAndQualifiers(srm[3]),
      },
      patchField,
    };
  }

  return { normal: { kind: 'natural', text: line }, patchField };
}

export function applyLineTokensToState(
  state: ParserExecutionState,
  tokens: CachedLineTokens,
  rawLine: string,
  lineno: number
): void {
  const line = rawLine.trim();

  if (state.in_patch_block && state.current_patch_ref) {
    if (line && tokens.patchField) {
      if (!state.pending_patches[state.current_patch_ref]) {
        state.pending_patches[state.current_patch_ref] = {};
      }
      state.pending_patches[state.current_patch_ref][tokens.patchField.key] = [
        tokens.patchField.val,
        tokens.patchField.was,
      ];
      return;
    }
    state.in_patch_block = false;
    state.current_patch_ref = null;
  }

  const normal = tokens.normal;
  if (normal.kind === 'empty' || normal.kind === 'comment') {
    return;
  }

  if (normal.kind === 'patch_heading') {
    state.in_patch_block = true;
    state.current_patch_ref = normal.refKey;
    state.pending_patch_lines[state.current_patch_ref] = lineno;
    return;
  }

  const ref: SourceRef = { line: lineno, text: line };
  const { model, issues, natural_lines, secrets, initial_knowledge } = state;

  switch (normal.kind) {
    case 'attr_directive': {
      const ent = model.resolve(normal.entityName) || model.getOrCreateEntity(normal.entityName, null, ref);
      if (normal.key === 'alias' || normal.key === 'aliases') {
        normal.val.split(/[,、]/).map(s => s.trim()).filter(Boolean).forEach(al => model.addAlias(ent.id, al));
      } else if (normal.key === 'existence') {
        ent.existence = normal.val;
      } else if (normal.key === 'layer' && isValidLayer(normal.val)) {
        ent.layer = normal.val;
      } else {
        ent.attributes[normal.key] = normal.val;
      }
      return;
    }
    case 'loc_directive': {
      const ent = model.resolve(normal.entityName) || model.getOrCreateEntity(normal.entityName, null, ref);
      ent.attributes.location = normal.locName;
      return;
    }
    case 'alias_directive': {
      const ent = model.resolve(normal.entityName) || model.getOrCreateEntity(normal.entityName, null, ref);
      for (const al of normal.aliases) {
        const collision = model.resolve(al);
        if (collision && collision.id !== ent.id) {
          issues.push({
            line: lineno,
            message: `Alias衝突: 「${al}」は既に「${collision.name}」と「${ent.name}」で重複指定されています。`,
          });
        } else {
          model.addAlias(ent.id, al);
        }
      }
      return;
    }
    case 'secret_directive': {
      secrets.push({
        id: normal.key,
        title: normal.key,
        keywords: normal.keywords,
        line: lineno,
      });
      return;
    }
    case 'know_directive': {
      for (const sk of normal.secretKeys) {
        initial_knowledge.push({ entityName: normal.entityName, secretId: sk, line: lineno });
      }
      return;
    }
    case 'entity_decl': {
      const existing = model.resolve(normal.name);
      if (existing !== null && existing.type !== "Unknown" && existing.type !== normal.declaredType) {
        issues.push({
          line: lineno,
          message: `Duplicate Entity宣言: 「${normal.name}」は既に型 '${existing.type}' として宣言されています (この行の型 '${normal.declaredType}' は無視されました)`,
        });
      }

      const entity = model.getOrCreateEntity(normal.name, normal.declaredType, ref);
      if (normal.layer) {
        if (isValidLayer(normal.layer)) {
          if (!entity.layer) {
            entity.layer = normal.layer;
          }
        } else {
          issues.push({
            line: lineno,
            message: `未知のLayer '${normal.layer}' (有効値: ${LAYER_HIERARCHY.join(', ')})`,
          });
        }
      }
      return;
    }
    case 'explicit_relation': {
      const source = model.getOrCreateEntity(normal.sourceName, normal.sourceType, ref);
      const target = model.getOrCreateEntity(normal.targetName, normal.targetType, ref);
      const parsedRel = normal.parsedRel;
      const rel = model.addRelation(source.id, target.id, parsedRel.relType, ref);
      if (parsedRel.status) rel.status = parsedRel.status;
      if (parsedRel.perspective) rel.perspective = parsedRel.perspective;
      if (parsedRel.validFrom !== undefined) rel.valid_from = parsedRel.validFrom;
      if (parsedRel.validTo !== undefined) rel.valid_to = parsedRel.validTo;
      if (parsedRel.perspective && parsedRel.perspective.startsWith('secret')) {
        const secId = parsedRel.secretKey || `${source.name}->${target.name}:${parsedRel.relType}`;
        secrets.push({
          id: secId,
          title: `${source.name}と${target.name}の秘密（${parsedRel.relType}）`,
          keywords: [parsedRel.relType, source.name, target.name],
          line: lineno,
          sourceName: source.name,
          targetName: target.name,
          relType: parsedRel.relType,
        });
      }
      return;
    }
    case 'shorthand_relation': {
      const source = model.getOrCreateEntity(normal.sourceName, null, ref);
      const target = model.getOrCreateEntity(normal.targetName, null, ref);
      const parsedRel = normal.parsedRel;
      const rel = model.addRelation(source.id, target.id, parsedRel.relType, ref);
      if (parsedRel.status) rel.status = parsedRel.status;
      if (parsedRel.perspective) rel.perspective = parsedRel.perspective;
      if (parsedRel.validFrom !== undefined) rel.valid_from = parsedRel.validFrom;
      if (parsedRel.validTo !== undefined) rel.valid_to = parsedRel.validTo;
      if (parsedRel.perspective && parsedRel.perspective.startsWith('secret')) {
        const secId = parsedRel.secretKey || `${source.name}->${target.name}:${parsedRel.relType}`;
        secrets.push({
          id: secId,
          title: `${source.name}と${target.name}の秘密（${parsedRel.relType}）`,
          keywords: [parsedRel.relType, source.name, target.name],
          line: lineno,
          sourceName: source.name,
          targetName: target.name,
          relType: parsedRel.relType,
        });
      }
      return;
    }
    case 'natural': {
      natural_lines.push({ line: lineno, text: normal.text });
      return;
    }
  }
}

export function parseCodexSyntax(text: string): ParseResult {
  const state = createInitialParserState();
  const rawLines = text.split('\n');

  for (let idx = 0; idx < rawLines.length; idx++) {
    const rawLine = rawLines[idx];
    const tokens = parseRawLineTokens(rawLine);
    applyLineTokensToState(state, tokens, rawLine, idx + 1);
  }

  const patch_conflicts = applyPatches(
    state.model,
    state.pending_patches,
    state.pending_patch_lines,
    state.issues
  );

  return {
    model: state.model,
    issues: state.issues,
    natural_lines: state.natural_lines,
    patch_conflicts,
    secrets: state.secrets,
    initial_knowledge: state.initial_knowledge,
  };
}

export function applyPatches(
  model: WorldModel,
  pending_patches: Record<string, Record<string, [string, string | null]>>,
  pending_patch_lines: Record<string, number>,
  issues: ParseIssue[]
): PatchConflict[] {
  const conflicts: PatchConflict[] = [];

  for (const [ref_key, fields] of Object.entries(pending_patches)) {
    const relation = model.findByRefKey(ref_key);
    const line_no = pending_patch_lines[ref_key] || 0;

    if (!relation) {
      issues.push({
        line: line_no,
        message: `Patch対象のRelationが見つかりません (ref=${ref_key})`,
      });
      continue;
    }

    for (const [key, [value, was]] of Object.entries(fields)) {
      let current: string;
      if (key === "type") {
        current = relation.type;
      } else if (key === "status") {
        current = relation.status;
      } else {
        issues.push({
          line: line_no,
          message: `未対応のPatchフィールド: ${key}`,
        });
        continue;
      }

      if (was !== null && was !== current) {
        conflicts.push({
          ref_key,
          field: key,
          line: line_no,
          text_value: current,
          patch_value: value,
          expected_was: was,
        });
        continue;
      }

      if (key === "type") {
        relation.type = value;
      } else if (key === "status") {
        relation.status = value;
      }
    }
  }

  return conflicts;
}
