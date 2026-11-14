/**
 * Story-to-World Automatic Extractor & Reverse-Engineering Engine
 * Analyzes story blocks, dialogues, and stage directions to detect new entities and inferred relationships,
 * allowing writers to reverse-engineer their world model directly from prose.
 */
import type { AxralStoryV1, StoryBlock } from './story';
import type { WorldModel } from './models';

export interface ExtractedEntityCandidate {
  id: string;
  name: string;
  type: string;
  suggestedLayer: string;
  sourceSceneId: string;
  sourceSceneTitle: string;
  sourceBlockId: string;
  contextText: string;
  confidence: number; // 0 to 1
}

export interface ExtractedRelationCandidate {
  id: string;
  sourceName: string;
  targetName: string;
  relType: string;
  sourceSceneId: string;
  sourceSceneTitle: string;
  sourceBlockId: string;
  contextText: string;
  confidence: number;
}

export interface StoryExtractionReport {
  entityCandidates: ExtractedEntityCandidate[];
  relationCandidates: ExtractedRelationCandidate[];
  totalCandidates: number;
}

// Common Japanese relationship keywords for detection in prose/dialogue
const RELATION_PATTERNS: { regex: RegExp; relType: string }[] = [
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[をに](?:裏切|背信)/, relType: '敵対' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[とを]?(?:対立|敵視|憎悪)/, relType: '敵対' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[をに]?(?:尊敬|慕っ|憧れ)/, relType: '友好' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[とを]?(?:同盟|協力|手を組)/, relType: '同盟' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[にへ]?(?:仕え|所属|忠誠)/, relType: '所属' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[をに]?(?:愛し|恋|好意)/, relType: '恋愛' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})の(?:師匠|弟子|教え子)/, relType: '師弟' },
  { regex: /([^、。\s「」]{1,12})[はが]、?([^、。\s「」]{1,12})[とを]?(?:契約|誓約)/, relType: '契約' }
];

export function extractWorldCandidatesFromStory(
  story: AxralStoryV1,
  worldModel: WorldModel
): StoryExtractionReport {
  const existingNames = new Set<string>();
  const existingPairs = new Set<string>();

  if (worldModel?.entities) {
    for (const ent of Object.values(worldModel.entities)) {
      existingNames.add(ent.name);
      for (const al of ent.aliases || []) existingNames.add(al);
    }
  }

  if (worldModel?.relations) {
    for (const rel of Object.values(worldModel.relations)) {
      const src = worldModel.entities[rel.source]?.name || rel.source;
      const tgt = worldModel.entities[rel.target]?.name || rel.target;
      existingPairs.add(`${src}->${tgt}:${rel.type}`);
      existingPairs.add(`${tgt}->${src}:${rel.type}`);
    }
  }

  const entityCandidatesMap = new Map<string, ExtractedEntityCandidate>();
  const relationCandidatesMap = new Map<string, ExtractedRelationCandidate>();

  for (const ch of story.chapters) {
    for (const sc of ch.scenes) {
      const sceneLayer = (sc as any).layer || 'Su-ken';

      for (const b of sc.blocks) {
        // 1. Detect character speakers from dialogue
        if (b.type === 'dialogue' && b.character_id && b.character_id.trim()) {
          const speaker = b.character_id.trim();
          if (!existingNames.has(speaker) && !entityCandidatesMap.has(speaker)) {
            entityCandidatesMap.set(speaker, {
              id: `cand_ent_${speaker}`,
              name: speaker,
              type: 'Character',
              suggestedLayer: sceneLayer,
              sourceSceneId: sc.id,
              sourceSceneTitle: sc.title,
              sourceBlockId: b.id,
              contextText: `台詞: 「${b.text.slice(0, 40)}」`,
              confidence: 0.95
            });
          }
        }

        // 2. Detect explicit entity bracket tags: [名前:型:Layer] or [[名前]]
        const bracketMatches = b.text.matchAll(/\[\[([^\]]+)\]\]/g);
        for (const m of bracketMatches) {
          const entityName = m[1].trim();
          if (entityName && !existingNames.has(entityName) && !entityCandidatesMap.has(entityName)) {
            entityCandidatesMap.set(entityName, {
              id: `cand_ent_${entityName}`,
              name: entityName,
              type: 'Unknown',
              suggestedLayer: sceneLayer,
              sourceSceneId: sc.id,
              sourceSceneTitle: sc.title,
              sourceBlockId: b.id,
              contextText: b.text.slice(0, 50),
              confidence: 0.9
            });
          }
        }

        // 3. Detect natural prose relationship patterns
        const text = b.text;
        for (const pat of RELATION_PATTERNS) {
          const m = pat.regex.exec(text);
          if (m) {
            const rawSrc = m[1].trim();
            const rawTgt = m[2].trim();
            // Filter noise / pronouns
            if (
              rawSrc.length >= 2 &&
              rawTgt.length >= 2 &&
              rawSrc !== rawTgt &&
              !['彼', '彼女', 'それ', '誰か', '自分', '私', '僕', '俺', 'その人'].includes(rawSrc) &&
              !['彼', '彼女', 'それ', '誰か', '自分', '私', '僕', '俺', 'その人'].includes(rawTgt)
            ) {
              const pairKey = `${rawSrc}->${rawTgt}:${pat.relType}`;
              if (!existingPairs.has(pairKey) && !relationCandidatesMap.has(pairKey)) {
                relationCandidatesMap.set(pairKey, {
                  id: `cand_rel_${pairKey}`,
                  sourceName: rawSrc,
                  targetName: rawTgt,
                  relType: pat.relType,
                  sourceSceneId: sc.id,
                  sourceSceneTitle: sc.title,
                  sourceBlockId: b.id,
                  contextText: m[0],
                  confidence: 0.8
                });
              }
            }
          }
        }
      }
    }
  }

  const entityCandidates = Array.from(entityCandidatesMap.values());
  const relationCandidates = Array.from(relationCandidatesMap.values());

  return {
    entityCandidates,
    relationCandidates,
    totalCandidates: entityCandidates.length + relationCandidates.length
  };
}

/**
 * Format accepted candidates into Codex syntax additions
 */
export function formatCandidatesToCodex(
  entities: ExtractedEntityCandidate[],
  relations: ExtractedRelationCandidate[]
): string {
  const lines: string[] = [];

  if (entities.length > 0) {
    lines.push('\n# 本文から自動抽出されたエンティティ');
    for (const e of entities) {
      lines.push(`[${e.name}:${e.type}:${e.suggestedLayer}]`);
    }
  }

  if (relations.length > 0) {
    lines.push('\n# 本文から自動抽出された関係性');
    for (const r of relations) {
      lines.push(`${r.sourceName} -> ${r.targetName} : ${r.relType}`);
    }
  }

  return lines.join('\n');
}
