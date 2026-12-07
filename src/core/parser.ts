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

export function parseCodexSyntax(text: string): ParseResult {
  const model = new WorldModel();
  const issues: ParseIssue[] = [];
  const natural_lines: NaturalLine[] = [];
  const secrets: SecretDeclaration[] = [];
  const initial_knowledge: KnowledgeAssignment[] = [];

  const pending_patches: Record<string, Record<string, [string, string | null]>> = {};
  const pending_patch_lines: Record<string, number> = {};

  let in_patch_block = false;
  let current_patch_ref: string | null = null;

  const rawLines = text.split('\n');

  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineno = idx + 1;
    const line = rawLines[idx].trim();

    if (in_patch_block && current_patch_ref) {
      if (line) {
        const fm = _PATCH_FIELD_RE.exec(line);
        if (fm) {
          const key = fm[1];
          const val = fm[2];
          const was = fm[3] ?? null;
          if (!pending_patches[current_patch_ref]) {
            pending_patches[current_patch_ref] = {};
          }
          pending_patches[current_patch_ref][key] = [val, was];
          continue;
        }
      }
      in_patch_block = false;
      current_patch_ref = null;
    }

    if (!line) {
      continue;
    }

    if (line.startsWith("#") || line.startsWith("```")) {
      continue;
    }

    const pm = _PATCH_HEADING_RE.exec(line);
    if (pm) {
      in_patch_block = true;
      current_patch_ref = pm[1].trim();
      pending_patch_lines[current_patch_ref] = lineno;
      continue;
    }

    const ref: SourceRef = { line: lineno, text: line };

    // Directive: @attr Name.key = value
    const attrM = _ATTR_DIRECTIVE_RE.exec(line);
    if (attrM) {
      const entityName = attrM[1].trim();
      const key = attrM[2].trim();
      const val = attrM[3].trim().replace(/^"(.*)"$/, '$1');
      const ent = model.resolve(entityName) || model.getOrCreateEntity(entityName, null, ref);
      if (key === 'alias' || key === 'aliases') {
        val.split(/[,、]/).map(s => s.trim()).filter(Boolean).forEach(al => model.addAlias(ent.id, al));
      } else if (key === 'existence') {
        ent.existence = val;
      } else if (key === 'layer' && isValidLayer(val)) {
        ent.layer = val;
      } else {
        ent.attributes[key] = val;
      }
      continue;
    }

    // Directive: @loc Name @ Location
    const locM = _LOC_DIRECTIVE_RE.exec(line);
    if (locM) {
      const entityName = locM[1].trim();
      const locName = locM[2].trim();
      const ent = model.resolve(entityName) || model.getOrCreateEntity(entityName, null, ref);
      ent.attributes.location = locName;
      continue;
    }

    // Directive: @alias Name : a1, a2
    const aliasM = _ALIAS_DIRECTIVE_RE.exec(line);
    if (aliasM) {
      const entityName = aliasM[1].trim();
      const aliases = aliasM[2].split(/[,、]/).map(s => s.trim()).filter(Boolean);
      const ent = model.resolve(entityName) || model.getOrCreateEntity(entityName, null, ref);
      for (const al of aliases) {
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
      continue;
    }

    // Directive: @secret Key : keywords...
    const secM = _SECRET_DIRECTIVE_RE.exec(line);
    if (secM) {
      const key = secM[1].trim();
      const rawKeywords = secM[2].split(/[,、/／]/).map(s => s.trim()).filter(Boolean);
      secrets.push({
        id: key,
        title: key,
        keywords: rawKeywords.length > 0 ? rawKeywords : [key],
        line: lineno,
      });
      continue;
    }

    // Directive: @know Entity : SecretKey1, SecretKey2
    const knowM = _KNOW_DIRECTIVE_RE.exec(line);
    if (knowM) {
      const entityName = knowM[1].trim();
      const secretKeys = knowM[2].split(/[,、]/).map(s => s.trim()).filter(Boolean);
      for (const sk of secretKeys) {
        initial_knowledge.push({ entityName, secretId: sk, line: lineno });
      }
      continue;
    }

    const edm = _ENTITY_DECL_RE.exec(line);
    if (edm) {
      const name = edm[1].trim();
      const declared_type = edm[2].trim();
      const layer = (edm[3] || "").trim() || null;

      const existing = model.resolve(name);
      if (existing !== null && existing.type !== "Unknown" && existing.type !== declared_type) {
        issues.push({
          line: lineno,
          message: `Duplicate Entity宣言: 「${name}」は既に型 '${existing.type}' として宣言されています (この行の型 '${declared_type}' は無視されました)`,
        });
      }

      const entity = model.getOrCreateEntity(name, declared_type, ref);
      if (layer) {
        if (isValidLayer(layer)) {
          if (!entity.layer) {
            entity.layer = layer;
          }
        } else {
          issues.push({
            line: lineno,
            message: `未知のLayer '${layer}' (有効値: ${LAYER_HIERARCHY.join(', ')})`,
          });
        }
      }
      continue;
    }

    const erm = _EXPLICIT_RELATION_RE.exec(line);
    if (erm) {
      const source = model.getOrCreateEntity(erm[1].trim(), erm[2].trim(), ref);
      const target = model.getOrCreateEntity(erm[3].trim(), erm[4].trim(), ref);
      const parsedRel = parseRelationTypeAndQualifiers(erm[5] || "");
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
      continue;
    }

    const srm = _SHORTHAND_RELATION_RE.exec(line);
    if (srm) {
      const source = model.getOrCreateEntity(srm[1].trim(), null, ref);
      const target = model.getOrCreateEntity(srm[2].trim(), null, ref);
      const parsedRel = parseRelationTypeAndQualifiers(srm[3]);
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
      continue;
    }

    natural_lines.push({ line: lineno, text: line });
  }

  const patch_conflicts = applyPatches(model, pending_patches, pending_patch_lines, issues);

  return {
    model,
    issues,
    natural_lines,
    patch_conflicts,
    secrets,
    initial_knowledge,
  };
}

function applyPatches(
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
