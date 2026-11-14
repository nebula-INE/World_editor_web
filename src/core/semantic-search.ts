/**
 * Fast Client-Side Semantic & Lore Search Engine
 * Uses Character N-gram (Bigram/Trigram) TF-IDF Vector Cosine Similarity
 * for instant, zero-latency matching across world entities, scenes, dialogues, and foreshadowing.
 */

export type SearchCategory = 'entity' | 'relation' | 'scene' | 'foreshadowing' | 'timeline_event';

export interface SearchDoc {
  id: string;
  category: SearchCategory;
  title: string;
  subtitle?: string;
  content: string;
  metadata?: Record<string, any>;
}

export interface SearchResult {
  doc: SearchDoc;
  score: number; // 0.0 - 1.0 (relevance)
  matchedTerms: string[];
}

export class SemanticSearchEngine {
  private documents: SearchDoc[] = [];
  private termDocFreq: Map<string, number> = new Map();
  private docVectors: Map<string, Map<string, number>> = new Map();
  private docLengths: Map<string, number> = new Map();

  /** Tokenize string into character bigrams and trigrams + words */
  private tokenize(text: string): string[] {
    const clean = text.toLowerCase().replace(/[\s\t\r\n]+/g, ' ');
    const tokens: string[] = [];

    // Word tokens
    const words = clean.split(/[\s,.:;!?"'()[\]{}<>《》「」・/＝=+\-#]+/);
    for (const w of words) {
      if (w.length >= 2) tokens.push(w);
    }

    // Character 2-grams & 3-grams for robust Japanese morphological matching
    for (let i = 0; i < clean.length - 1; i++) {
      tokens.push(clean.slice(i, i + 2));
      if (i < clean.length - 2) {
        tokens.push(clean.slice(i, i + 3));
      }
    }

    return tokens;
  }

  /** Index a collection of documents */
  indexDocuments(docs: SearchDoc[]): void {
    this.documents = docs;
    this.termDocFreq.clear();
    this.docVectors.clear();
    this.docLengths.clear();

    const n = docs.length;
    if (n === 0) return;

    // Phase 1: Compute Term Frequencies and Document Frequencies
    const docTfs: Map<string, Map<string, number>> = new Map();

    for (const doc of docs) {
      const fullText = `${doc.title} ${doc.subtitle || ''} ${doc.content}`;
      const tokens = this.tokenize(fullText);
      const tf = new Map<string, number>();

      for (const t of tokens) {
        tf.set(t, (tf.get(t) || 0) + 1);
      }
      docTfs.set(doc.id, tf);

      for (const t of tf.keys()) {
        this.termDocFreq.set(t, (this.termDocFreq.get(t) || 0) + 1);
      }
    }

    // Phase 2: Compute TF-IDF Vectors & Euclidean Lengths
    for (const doc of docs) {
      const tf = docTfs.get(doc.id) || new Map();
      const vector = new Map<string, number>();
      let sumSq = 0;

      for (const [term, freq] of tf.entries()) {
        const df = this.termDocFreq.get(term) || 1;
        const idf = Math.log(1 + n / df);
        const weight = (1 + Math.log(freq)) * idf;
        vector.set(term, weight);
        sumSq += weight * weight;
      }

      this.docVectors.set(doc.id, vector);
      this.docLengths.set(doc.id, Math.sqrt(sumSq) || 1);
    }
  }

  /** Search by query string using Cosine Similarity */
  search(query: string, options: { category?: SearchCategory | 'all'; limit?: number } = {}): SearchResult[] {
    const { category = 'all', limit = 12 } = options;
    if (!query.trim() || this.documents.length === 0) return [];

    const queryTokens = this.tokenize(query);
    if (queryTokens.length === 0) return [];

    const n = this.documents.length;
    const queryTf = new Map<string, number>();
    for (const t of queryTokens) {
      queryTf.set(t, (queryTf.get(t) || 0) + 1);
    }

    const queryVector = new Map<string, number>();
    let qSumSq = 0;

    for (const [term, freq] of queryTf.entries()) {
      const df = this.termDocFreq.get(term) || 1;
      const idf = Math.log(1 + n / df);
      const weight = (1 + Math.log(freq)) * idf;
      queryVector.set(term, weight);
      qSumSq += weight * weight;
    }

    const qLength = Math.sqrt(qSumSq) || 1;
    const results: SearchResult[] = [];

    for (const doc of this.documents) {
      if (category !== 'all' && doc.category !== category) continue;

      const docVec = this.docVectors.get(doc.id);
      const docLen = this.docLengths.get(doc.id) || 1;
      if (!docVec) continue;

      let dotProduct = 0;
      const matchedTerms: string[] = [];

      for (const [term, qWeight] of queryVector.entries()) {
        const dWeight = docVec.get(term);
        if (dWeight !== undefined) {
          dotProduct += qWeight * dWeight;
          if (term.length >= 2 && !matchedTerms.includes(term)) {
            matchedTerms.push(term);
          }
        }
      }

      if (dotProduct > 0) {
        // Boost if title matches exactly or contains query directly
        let score = dotProduct / (qLength * docLen);
        if (doc.title.toLowerCase().includes(query.toLowerCase())) {
          score = Math.min(1.0, score * 1.5 + 0.2);
        }

        results.push({
          doc,
          score: Math.round(score * 100) / 100,
          matchedTerms: matchedTerms.slice(0, 5)
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }
}
