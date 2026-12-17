import React, { useState, useRef, useEffect } from 'react';
import * as OpenCC from 'opencc-js';
import {
  FileText,
  Languages,
  Sparkles,
  Download,
  Scissors,
  ArrowLeft,
  Copy,
  Check,
  Search,
  Edit3,
  Play,
  RotateCcw,
  Clock,
  Layers,
  Archive,
  FileCode,
  Share2,
  ListOrdered,
  CheckSquare,
  Bookmark,
  ChevronRight,
  ExternalLink,
  Wand2,
  AlertCircle,
  BookOpen,
  Loader2,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  TranscriptionProject,
  SubtitleSegment,
  SUPPORTED_LANGUAGES,
  SupportedLanguage,
  ApiConfig,
  ProofreadChange,
} from '../types';
import { AudioPlayer } from './AudioPlayer';
import { formatAudioTime } from '../utils/audioUtils';
import {
  generateSrtContent,
  generateVttContent,
  generateTxtTranscript,
  generateMarkdownReport,
  downloadFile,
  downloadAllInZip,
  secondsToDisplayTime,
  secondsToSrtTime,
} from '../utils/subtitleUtils';

interface TranscriptDetailViewProps {
  project: TranscriptionProject;
  audioBlob?: Blob | null;
  apiConfig?: ApiConfig;
  onBack: () => void;
  onUpdateProject: (updated: TranscriptionProject) => void;
  onRetranscribe?: () => void;
}

export const TranscriptDetailView: React.FC<TranscriptDetailViewProps> = ({
  project,
  audioBlob,
  apiConfig,
  onBack,
  onUpdateProject,
  onRetranscribe,
}) => {
  const [activeTab, setActiveTab] = useState<'subtitles' | 'proofread' | 'translation' | 'summary' | 'export' | 'chunks'>('subtitles');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedType, setCopiedType] = useState<string | null>(null);

  // Subtitle View Mode: cards vs continuous
  const [subtitleMode, setSubtitleMode] = useState<'cards' | 'continuous'>('cards');

  // Translation State
  const [selectedLangCode, setSelectedLangCode] = useState<string>('en');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translationStage, setTranslationStage] = useState<string>('');
  const [translationProgress, setTranslationProgress] = useState<{
    completedBatches: number;
    totalBatches: number;
    completedSegments: number;
    totalSegments: number;
  } | null>(null);
  const [translationDisplayMode, setTranslationDisplayMode] = useState<'bilingual' | 'translatedOnly'>('bilingual');
  const [translationError, setTranslationError] = useState<string | null>(null);

  // AI Proofreading & Semantic Correction State
  const [proofreadMode, setProofreadMode] = useState<'typo' | 'semantic' | 'glossary'>('semantic');
  const [proofreadVocabText, setProofreadVocabText] = useState<string>(() => {
    if (project.customVocabulary && project.customVocabulary.length > 0) {
      return project.customVocabulary.join('\n');
    }
    try {
      return localStorage.getItem('audioscribe_custom_vocabulary') || '';
    } catch {
      return '';
    }
  });
  const [proofreadInstructions, setProofreadInstructions] = useState<string>('');
  const [isProofreading, setIsProofreading] = useState<boolean>(false);
  const [proofreadProgress, setProofreadProgress] = useState<{ current: number; total: number } | null>(null);
  const [proofreadError, setProofreadError] = useState<string | null>(null);
  const [proofreadSuccessBanner, setProofreadSuccessBanner] = useState<string | null>(null);
  const [autoSyncSummaryAfterProofread, setAutoSyncSummaryAfterProofread] = useState<boolean>(true);
  const [isSyncingSummary, setIsSyncingSummary] = useState<boolean>(false);
  const [summarySyncStage, setSummarySyncStage] = useState<string>('');
  const [summarySyncError, setSummarySyncError] = useState<string | null>(null);
  const [summarySyncNotice, setSummarySyncNotice] = useState<string | null>(null);
  const [proofreadPreview, setProofreadPreview] = useState<{
    correctedSegments: SubtitleSegment[];
    correctedTranscript: string;
    changes: ProofreadChange[];
    modelUsed: string;
    mode: 'typo' | 'semantic' | 'glossary';
    proofreadAt: string;
  } | null>(null);
  const [selectedChangeIds, setSelectedChangeIds] = useState<Record<number, boolean>>({});

  // Editing Segment
  const [editingSegmentId, setEditingSegmentId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState<string>('');
  const [editingStart, setEditingStart] = useState<string>('');
  const [editingEnd, setEditingEnd] = useState<string>('');
  const [convertedFeedback, setConvertedFeedback] = useState<boolean>(false);

  // Sync proofreading vocabulary when switching projects
  useEffect(() => {
    if (project.customVocabulary && project.customVocabulary.length > 0) {
      setProofreadVocabText(project.customVocabulary.join('\n'));
    }
    setProofreadPreview(null);
    setProofreadError(null);
    setProofreadSuccessBanner(null);
    setSummarySyncError(null);
    setSummarySyncNotice(null);
  }, [project.id]);

  // One-click convert all subtitles and summary to Traditional Chinese
  const handleConvertToTraditional = () => {
    try {
      const s2tw = OpenCC.Converter({ from: 'cn', to: 'tw' });
      const updatedSegments = project.segments.map((s) => ({
        ...s,
        text: s2tw(s.text),
        speaker: s.speaker ? s2tw(s.speaker) : s.speaker,
      }));
      const updatedFullTranscript = s2tw(project.fullTranscript || '');
      let updatedSummary = project.summary;
      if (project.summary) {
        updatedSummary = {
          ...project.summary,
          executiveSummary: project.summary.executiveSummary ? s2tw(project.summary.executiveSummary) : '',
          keyPoints: project.summary.keyPoints?.map((kp) => s2tw(kp)) || [],
          actionItems: project.summary.actionItems?.map((ai) => s2tw(ai)) || [],
          chapters:
            project.summary.chapters?.map((ch) => ({
              ...ch,
              title: s2tw(ch.title),
              description: s2tw(ch.description),
            })) || [],
          keywords: project.summary.keywords?.map((kw) => s2tw(kw)) || [],
          toneAndSentiment: project.summary.toneAndSentiment ? s2tw(project.summary.toneAndSentiment) : '',
          targetAudience: project.summary.targetAudience ? s2tw(project.summary.targetAudience) : '',
        };
      }

      onUpdateProject({
        ...project,
        fullTranscript: updatedFullTranscript,
        segments: updatedSegments,
        summary: updatedSummary,
      });

      setConvertedFeedback(true);
      setTimeout(() => setConvertedFeedback(false), 2500);
    } catch (err) {
      console.error('Failed to convert to Traditional Chinese:', err);
    }
  };
  const [editingSpeaker, setEditingSpeaker] = useState<string>('');

  const playerRef = useRef<HTMLAudioElement | null>(null);
  const activeSegmentRef = useRef<HTMLDivElement | null>(null);

  // Active Subtitle Segment
  const activeSegmentIndex = project.segments.findIndex(
    (seg) => currentTime >= seg.start && currentTime <= seg.end
  );

  // Auto scroll to active segment in card mode
  useEffect(() => {
    if (activeSegmentRef.current && subtitleMode === 'cards') {
      activeSegmentRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [activeSegmentIndex, subtitleMode]);

  // Seek Audio
  const handleSeek = (time: number) => {
    setCurrentTime(time);
    if (playerRef.current) {
      playerRef.current.currentTime = time;
      playerRef.current.play().catch(() => {});
    }
  };

  // Copy with feedback
  const handleCopy = (text: string, typeKey: string) => {
    navigator.clipboard.writeText(text);
    setCopiedType(typeKey);
    setTimeout(() => setCopiedType(null), 2000);
  };

  // Shared helper to build platform-aware API headers
  const buildApiHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const activePlatform = apiConfig?.platform || 'gemini_api';
    const activeKey =
      activePlatform === 'agent_platform'
        ? (apiConfig?.agentPlatformKey || apiConfig?.apiKey || '')
        : (apiConfig?.geminiApiKey || apiConfig?.apiKey || '');

    if (activeKey.trim()) {
      headers['x-gemini-api-key'] = activeKey.trim();
    }
    if (apiConfig?.geminiApiKey?.trim()) {
      headers['x-ai-studio-key'] = apiConfig.geminiApiKey.trim();
    }
    if (apiConfig?.agentPlatformKey?.trim()) {
      headers['x-agent-platform-key'] = apiConfig.agentPlatformKey.trim();
    }
    headers['x-platform-type'] = activePlatform;

    if (activePlatform === 'agent_platform') {
      if (apiConfig?.gcpProjectId) {
        headers['x-gcp-project-id'] = apiConfig.gcpProjectId;
      }
      if (apiConfig?.gcpLocation) {
        headers['x-gcp-location'] = apiConfig.gcpLocation;
      }
    }
    return headers;
  };

  // Trigger AI Proofreading & Semantic Correction (Default: Gemini 4 Hydrogen)
  // Batches up to 50 segments per request so long transcripts never exceed proxy timeouts
  const handleRunProofread = async () => {
    setIsProofreading(true);
    setProofreadError(null);
    setProofreadSuccessBanner(null);

    const parsedVocab = Array.from(
      new Set(
        proofreadVocabText
          .split(/[\n,，、;；]+/)
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
      )
    ).slice(0, 200);

    const CLIENT_BATCH_SIZE = 50;
    const totalBatches = Math.max(1, Math.ceil(project.segments.length / CLIENT_BATCH_SIZE));
    setProofreadProgress({ current: 1, total: totalBatches });

    try {
      const mergedSegments: SubtitleSegment[] = [];
      const mergedChanges: ProofreadChange[] = [];
      let lastModelUsed = 'gemini-4-hydrogen';
      let lastProofreadAt = new Date().toISOString();

      for (let b = 0; b < totalBatches; b++) {
        setProofreadProgress({ current: b + 1, total: totalBatches });
        const batchSegments = project.segments.slice(
          b * CLIENT_BATCH_SIZE,
          (b + 1) * CLIENT_BATCH_SIZE
        );

        const response = await fetch('/api/proofread', {
          method: 'POST',
          headers: buildApiHeaders(),
          body: JSON.stringify({
            segments: batchSegments,
            fullTranscript: batchSegments.map((s) => s.text).join('\n'),
            customVocabulary: parsedVocab,
            mode: proofreadMode,
            customInstructions: proofreadInstructions.trim() || undefined,
            languageHint: project.sourceLanguage || 'zh-TW',
          }),
        });

        const text = await response.text();
        let result: any = null;
        try {
          result = JSON.parse(text);
        } catch {
          // Not valid JSON
        }

        if (!response.ok || !result || result.error || !Array.isArray(result.correctedSegments)) {
          const isHtml = text.trimStart().startsWith('<');
          const errorMsg =
            result?.error ||
            result?.message ||
            (isHtml
              ? `伺服器回應格式異常 (HTTP ${response.status})，請重新整理頁面後再試一次。`
              : text.slice(0, 300)) ||
            'AI 校對與字義修正失敗';
          throw new Error(
            totalBatches > 1 ? `第 ${b + 1}/${totalBatches} 批校對失敗：${errorMsg}` : errorMsg
          );
        }

        mergedSegments.push(...result.correctedSegments);
        if (Array.isArray(result.changes)) {
          mergedChanges.push(...result.changes);
        }
        if (result.modelUsed) lastModelUsed = result.modelUsed;
        if (result.proofreadAt) lastProofreadAt = result.proofreadAt;
      }

      const initialSelection: Record<number, boolean> = {};
      mergedChanges.forEach((ch) => {
        initialSelection[ch.segmentId] = true;
      });

      setSelectedChangeIds(initialSelection);
      setProofreadPreview({
        correctedSegments: mergedSegments.length > 0 ? mergedSegments : project.segments,
        correctedTranscript: mergedSegments.map((s) => s.text).join('\n') || project.fullTranscript,
        changes: mergedChanges,
        modelUsed: lastModelUsed,
        mode: proofreadMode,
        proofreadAt: lastProofreadAt,
      });
    } catch (err: any) {
      console.error('Proofread error:', err);
      setProofreadError(err.message || 'AI 校對請求失敗，請確認 API 連線與金鑰狀態。');
    } finally {
      setIsProofreading(false);
      setProofreadProgress(null);
    }
  };

  // Regenerate & sync AI Summary from the latest segments & custom vocabulary via async job queue
  const handleRegenerateSummary = async (targetProject: TranscriptionProject = project) => {
    setIsSyncingSummary(true);
    setSummarySyncStage('正在提交 AI 深度摘要分析任務...');
    setSummarySyncError(null);
    setSummarySyncNotice(null);

    try {
      const latestTranscript =
        targetProject.segments.map((s) => s.text).join('\n') || targetProject.fullTranscript;

      const payloadBody = JSON.stringify({
        transcript: latestTranscript,
        segments: targetProject.segments,
        customVocabulary: targetProject.customVocabulary || [],
        language: 'zh-TW',
      });

      const runSyncFallback = async () => {
        setSummarySyncStage('正在生成 AI 深度內容摘要與章節...');
        const response = await fetch('/api/summarize', {
          method: 'POST',
          headers: buildApiHeaders(),
          body: payloadBody,
        });
        const text = await response.text();
        let parsed: any = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          // ignore
        }
        if (!response.ok || !parsed || !parsed.summary) {
          const isHtml = text.trimStart().startsWith('<');
          throw new Error(
            parsed?.error ||
              parsed?.message ||
              (isHtml ? `伺服器回應異常 (HTTP ${response.status})` : text.slice(0, 200)) ||
              '同步更新 AI 內容摘要失敗'
          );
        }
        return parsed;
      };

      let result: any = null;

      const submitRes = await fetch('/api/summarize-job', {
        method: 'POST',
        headers: buildApiHeaders(),
        body: payloadBody,
      });

      if (submitRes.status === 404) {
        result = await runSyncFallback();
      } else {
        const submitText = await submitRes.text();
        let submitJson: any = null;
        try {
          submitJson = JSON.parse(submitText);
        } catch {
          // ignore
        }

        if (!submitRes.ok || !submitJson?.jobId) {
          const isHtml = submitText.trimStart().startsWith('<');
          throw new Error(
            submitJson?.error ||
              submitJson?.message ||
              (isHtml ? `伺服器回應異常 (HTTP ${submitRes.status})` : submitText.slice(0, 200)) ||
              '提交 AI 摘要任務失敗'
          );
        }

        if (submitJson.stage) {
          setSummarySyncStage(submitJson.stage);
        }

        const startMs = Date.now();
        let consecutiveErrors = 0;
        while (Date.now() - startMs < 240_000) {
          await new Promise((r) => setTimeout(r, 1500));
          try {
            const pollRes = await fetch(`/api/summarize-job/${encodeURIComponent(submitJson.jobId)}`, {
              method: 'GET',
              cache: 'no-store',
            });

            if (pollRes.status === 404) {
              result = await runSyncFallback();
              break;
            }

            if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504 || pollRes.status === 429) {
              consecutiveErrors++;
              if (consecutiveErrors <= 6) continue;
              throw new Error(`輪詢摘要狀態暫時忙碌 (HTTP ${pollRes.status})`);
            }

            const pollData = await pollRes.json();
            consecutiveErrors = 0;

            if (pollData?.status === 'processing') {
              const secHint = pollData.elapsedSec > 0 ? ` (${pollData.elapsedSec}s)` : '';
              setSummarySyncStage(`${pollData.stage || 'AI 正在生成內容摘要...'}${secHint}`);
              continue;
            }

            if (pollData?.status === 'completed' && pollData.result?.summary) {
              result = pollData.result;
              break;
            }

            if (pollData?.status === 'failed') {
              throw new Error(pollData.error || '同步更新 AI 內容摘要失敗');
            }
          } catch (pollErr: any) {
            if (pollErr?.message && !pollErr.message.includes('Failed to fetch')) {
              throw pollErr;
            }
            consecutiveErrors++;
            if (consecutiveErrors > 6) {
              throw new Error('查詢摘要進度時網路中斷，請稍後再試。');
            }
          }
        }
      }

      if (!result || !result.summary) {
        throw new Error('同步更新 AI 內容摘要逾時，請稍後重試。');
      }

      const syncedProject: TranscriptionProject = {
        ...targetProject,
        summary: result.summary,
        proofreadRecord: targetProject.proofreadRecord
          ? {
              ...targetProject.proofreadRecord,
              summarySynced: true,
            }
          : undefined,
        updatedAt: new Date().toISOString(),
      };

      onUpdateProject(syncedProject);
      const modelLabel = result.modelUsed ? `（模型：${result.modelUsed}）` : '';
      setSummarySyncNotice(`已依據最新字幕同步更新 AI 內容摘要、要點與章節${modelLabel}。`);
      return { ok: true as const, modelUsed: result.modelUsed as string | undefined };
    } catch (err: any) {
      console.error('Summary sync error:', err);
      const msg = err.message || '同步更新 AI 內容摘要失敗，請稍後重試。';
      setSummarySyncError(msg);
      return { ok: false as const, error: msg };
    } finally {
      setIsSyncingSummary(false);
      setSummarySyncStage('');
    }
  };

  // Apply selected proofreading changes to project (saving snapshot for undo + auto-syncing AI Summary)
  const handleApplyProofread = async () => {
    if (!proofreadPreview) return;

    const selectedChanges = proofreadPreview.changes.filter((ch) => selectedChangeIds[ch.segmentId]);
    if (selectedChanges.length === 0) return;

    const changeMap = new Map<number, string>();
    selectedChanges.forEach((ch) => {
      changeMap.set(ch.segmentId, ch.corrected);
    });

    const previousSegmentsSnapshot = project.segments.map((s) => ({ ...s }));
    const previousTranscriptSnapshot = project.fullTranscript;
    const previousSummarySnapshot = project.summary ? { ...project.summary } : undefined;

    const updatedSegments = project.segments.map((seg) => {
      if (changeMap.has(seg.id)) {
        return {
          ...seg,
          text: changeMap.get(seg.id)!,
        };
      }
      return seg;
    });

    const parsedVocab = Array.from(
      new Set(
        proofreadVocabText
          .split(/[\n,，、;；]+/)
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
      )
    ).slice(0, 200);

    const updatedProject: TranscriptionProject = {
      ...project,
      segments: updatedSegments,
      fullTranscript: updatedSegments.map((s) => s.text).join('\n'),
      customVocabulary: parsedVocab.length > 0 ? parsedVocab : project.customVocabulary,
      proofreadRecord: {
        proofreadAt: proofreadPreview.proofreadAt,
        modelUsed: proofreadPreview.modelUsed,
        mode: proofreadPreview.mode,
        changesCount: selectedChanges.length,
        changes: selectedChanges,
        summarySynced: false,
        previousSegments: previousSegmentsSnapshot,
        previousTranscript: previousTranscriptSnapshot,
        previousSummary: previousSummarySnapshot,
      },
      updatedAt: new Date().toISOString(),
    };

    onUpdateProject(updatedProject);
    setProofreadPreview(null);

    if (autoSyncSummaryAfterProofread) {
      setProofreadSuccessBanner(
        `已套用 ${selectedChanges.length} 處 AI 校對修正，正在依最新字幕同步更新 AI 內容摘要與章節...`
      );
      const syncRes = await handleRegenerateSummary(updatedProject);
      if (syncRes.ok) {
        setProofreadSuccessBanner(
          `已套用 ${selectedChanges.length} 處 AI 校對修正（模型：${proofreadPreview.modelUsed}），並已同步更新「AI 深度內容摘要」與章節時間軸！原始版本已備份可隨時還原。`
        );
      } else {
        setProofreadSuccessBanner(
          `已套用 ${selectedChanges.length} 處字幕修正，但內容摘要自動同步失敗（${syncRes.error}），您可至「AI 深度內容摘要」分頁手動點擊重新同步。`
        );
      }
    } else {
      setProofreadSuccessBanner(
        `已套用 ${selectedChanges.length} 處 AI 校對修正（模型：${proofreadPreview.modelUsed}），原始版本已備份可隨時還原。`
      );
    }
  };

  // Restore project to the snapshot before last applied AI proofread (including previous summary)
  const handleRestoreBeforeProofread = () => {
    const prevSegs = project.proofreadRecord?.previousSegments;
    if (!prevSegs || prevSegs.length === 0) return;

    const updatedProject: TranscriptionProject = {
      ...project,
      segments: prevSegs,
      fullTranscript:
        project.proofreadRecord?.previousTranscript || prevSegs.map((s) => s.text).join('\n'),
      summary: project.proofreadRecord?.previousSummary || project.summary,
      proofreadRecord: undefined,
      updatedAt: new Date().toISOString(),
    };

    onUpdateProject(updatedProject);
    setProofreadPreview(null);
    setSummarySyncNotice(null);
    setSummarySyncError(null);
    setProofreadSuccessBanner('已還原至 AI 校對前的原始字幕與內容摘要版本。');
  };

  // Trigger Batched Async Translation
  const handleTranslate = async (langCode: string) => {
    const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
    const langName = langObj ? langObj.name : langCode;

    setIsTranslating(true);
    setTranslationError(null);
    setTranslationStage(`正在提交 ${langName} 分批翻譯任務（共 ${project.segments.length} 句）...`);
    setTranslationProgress({
      completedBatches: 0,
      totalBatches: Math.max(1, Math.ceil(project.segments.length / 90)),
      completedSegments: 0,
      totalSegments: project.segments.length,
    });

    const payloadBody = JSON.stringify({
      segments: project.segments,
      targetLanguage: langCode,
      targetLanguageName: langName,
      fileName: project.fileName,
      customVocabulary: project.customVocabulary || [],
    });

    const runSyncFallback = async () => {
      setTranslationStage(`正在翻譯 ${langName} 字幕（共 ${project.segments.length} 句）...`);
      const response = await fetch('/api/translate-subtitles', {
        method: 'POST',
        headers: buildApiHeaders(),
        body: payloadBody,
      });
      const text = await response.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        // ignore
      }
      if (!response.ok || !parsed || !Array.isArray(parsed.segments)) {
        const errorMsg =
          parsed?.error ||
          parsed?.message ||
          (text.trimStart().startsWith('<') ? `伺服器回應錯誤 (${response.status})` : text.slice(0, 200)) ||
          '字幕翻譯失敗';
        throw new Error(errorMsg);
      }
      return parsed;
    };

    try {
      let result: any = null;
      const submitRes = await fetch('/api/translate-job', {
        method: 'POST',
        headers: buildApiHeaders(),
        body: payloadBody,
      });

      if (submitRes.status === 404) {
        result = await runSyncFallback();
      } else {
        const submitText = await submitRes.text();
        let submitJson: any = null;
        try {
          submitJson = JSON.parse(submitText);
        } catch {
          // ignore
        }

        if (!submitRes.ok || !submitJson?.jobId) {
          const errMsg =
            submitJson?.error ||
            submitJson?.message ||
            (submitText.trimStart().startsWith('<') ? `伺服器回應錯誤 (${submitRes.status})` : submitText.slice(0, 200)) ||
            '提交字幕翻譯任務失敗';
          throw new Error(errMsg);
        }

        if (submitJson.stage) setTranslationStage(submitJson.stage);
        if (submitJson.progress) setTranslationProgress(submitJson.progress);

        const startMs = Date.now();
        const maxWaitMs = 600_000; // 10 minutes ceiling for very long 1hr+ videos
        let consecutiveErrors = 0;

        while (Date.now() - startMs < maxWaitMs) {
          await new Promise((r) => setTimeout(r, 1500));
          try {
            const pollRes = await fetch(`/api/translate-job/${encodeURIComponent(submitJson.jobId)}`, {
              method: 'GET',
              cache: 'no-store',
            });

            if (pollRes.status === 404) {
              result = await runSyncFallback();
              break;
            }

            if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504 || pollRes.status === 429) {
              consecutiveErrors++;
              if (consecutiveErrors <= 6) continue;
              throw new Error(`查詢翻譯進度暫時忙碌 (HTTP ${pollRes.status})`);
            }

            const pollData = await pollRes.json();
            consecutiveErrors = 0;

            if (pollData?.progress) {
              setTranslationProgress(pollData.progress);
            }

            if (pollData?.status === 'processing') {
              const secHint = pollData.elapsedSec > 0 ? ` (${pollData.elapsedSec}s)` : '';
              setTranslationStage(`${pollData.stage || '正在分批翻譯字幕...'}${secHint}`);
              continue;
            }

            if (pollData?.status === 'completed' && pollData.result?.segments) {
              result = pollData.result;
              break;
            }

            if (pollData?.status === 'failed') {
              throw new Error(pollData.error || '字幕翻譯失敗');
            }
          } catch (pollErr: any) {
            if (pollErr?.message && !pollErr.message.includes('Failed to fetch')) {
              throw pollErr;
            }
            consecutiveErrors++;
            if (consecutiveErrors > 6) {
              throw new Error('查詢翻譯進度時網路中斷，請稍後再試。');
            }
          }
        }
      }

      if (!result || !Array.isArray(result.segments)) {
        throw new Error('字幕翻譯逾時或未回傳有效譯文，請重試。');
      }

      const updatedTranslations = {
        ...(project.translations || {}),
        [langCode]: result,
      };

      const updatedProject: TranscriptionProject = {
        ...project,
        translations: updatedTranslations,
        updatedAt: new Date().toISOString(),
      };

      onUpdateProject(updatedProject);
    } catch (err: any) {
      console.error('Translation error:', err);
      setTranslationError(err.message || '字幕翻譯失敗，請確認 API 連線。');
    } finally {
      setIsTranslating(false);
      setTranslationStage('');
      setTranslationProgress(null);
    }
  };

  // Save edited segment (including optional start/end timestamp adjustments)
  const handleSaveSegment = (segId: number) => {
    const parsedStart = parseFloat(editingStart);
    const parsedEnd = parseFloat(editingEnd);

    const updatedSegments = project.segments.map((seg) => {
      if (seg.id === segId) {
        const nextStart =
          Number.isFinite(parsedStart) && parsedStart >= 0 ? Number(parsedStart.toFixed(2)) : seg.start;
        const nextEnd =
          Number.isFinite(parsedEnd) && parsedEnd > nextStart + 0.1
            ? Number(parsedEnd.toFixed(2))
            : Math.max(Number((nextStart + 0.5).toFixed(2)), seg.end);
        return {
          ...seg,
          start: nextStart,
          end: nextEnd,
          startTimeStr: secondsToSrtTime(nextStart),
          endTimeStr: secondsToSrtTime(nextEnd),
          text: editingText.trim(),
          speaker: editingSpeaker.trim(),
        };
      }
      return seg;
    });

    const updatedProject: TranscriptionProject = {
      ...project,
      segments: updatedSegments,
      fullTranscript: updatedSegments.map((s) => s.text).join('\n'),
      updatedAt: new Date().toISOString(),
    };

    onUpdateProject(updatedProject);
    setEditingSegmentId(null);
  };

  const currentTranslation = project.translations?.[selectedLangCode];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-5 rounded-2xl shadow-xl">
        <div className="flex items-center space-x-4">
          <button
            type="button"
            onClick={onBack}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="返回儀表板"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight line-clamp-1">
                {project.title || project.fileName}
              </h1>
              {project.isChunked && (
                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
                  <Scissors className="w-3.5 h-3.5" />
                  <span>30分+ 分段轉錄</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
              <span>長度: {formatAudioTime(project.duration)}</span>
              <span>·</span>
              <span>{project.segments.length} 條 SRT 字幕句</span>
              <span>·</span>
              <span>建立時間: {new Date(project.createdAt).toLocaleString('zh-TW')}</span>
            </div>
          </div>
        </div>

        {/* Quick Actions: Re-transcribe & Export All */}
        <div className="flex items-center space-x-2 self-end md:self-auto">
          {audioBlob && onRetranscribe && (
            <button
              type="button"
              onClick={onRetranscribe}
              title="使用最新波形分段對齊引擎重新辨識此音訊"
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-semibold transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>重新辨識</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadAllInZip(project)}
            className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/25 transition-all"
          >
            <Archive className="w-4 h-4" />
            <span>一鍵打包下載全部 (.zip)</span>
          </button>
        </div>
      </div>

      {/* Sticky Audio Player Bar */}
      <div className="sticky top-20 z-30 shadow-2xl">
        <AudioPlayer
          audioBlob={audioBlob}
          audioSrc={project.audioBlobUrl}
          currentTime={currentTime}
          duration={project.duration}
          onTimeUpdate={(t) => setCurrentTime(t)}
          onSeek={handleSeek}
          playerRef={playerRef}
        />
      </div>

      {/* Studio Navigation Tabs */}
      <div className="flex p-1.5 bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
        <button
          id="tab-subtitles"
          onClick={() => setActiveTab('subtitles')}
          className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'subtitles'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>逐字稿與 SRT 字幕</span>
        </button>

        <button
          id="tab-proofread"
          onClick={() => setActiveTab('proofread')}
          className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'proofread'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Wand2 className="w-4 h-4 text-cyan-300" />
          <span>AI 校對與字義修正</span>
          {project.proofreadRecord && (
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/25 text-emerald-200 text-[10px]">
              已校對
            </span>
          )}
        </button>

        <button
          id="tab-translation"
          onClick={() => setActiveTab('translation')}
          className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'translation'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Languages className="w-4 h-4" />
          <span>多語言翻譯字幕</span>
          {Object.keys(project.translations || {}).length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-indigo-500/30 text-indigo-200 text-[10px]">
              {Object.keys(project.translations).length}
            </span>
          )}
        </button>

        <button
          id="tab-summary"
          onClick={() => setActiveTab('summary')}
          className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'summary'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>AI 深度內容摘要</span>
          {isSyncingSummary && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
          )}
        </button>

        <button
          id="tab-export"
          onClick={() => setActiveTab('export')}
          className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'export'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Download className="w-4 h-4" />
          <span>多元匯出中心</span>
        </button>

        {project.isChunked && (
          <button
            id="tab-chunks"
            onClick={() => setActiveTab('chunks')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
              activeTab === 'chunks'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Scissors className="w-4 h-4 text-amber-400" />
            <span>分段切割紀錄</span>
          </button>
        )}
      </div>

      {/* ---------------- TAB 1: SUBTITLES & TRANSCRIPT ---------------- */}
      {activeTab === 'subtitles' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          {/* Controls Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-4 border-b border-slate-800">
            {/* Search */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="搜尋逐字稿關鍵字..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-4 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Mode & Copy buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:self-auto">
              <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setSubtitleMode('cards')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    subtitleMode === 'cards'
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  字幕卡片模式
                </button>
                <button
                  type="button"
                  onClick={() => setSubtitleMode('continuous')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    subtitleMode === 'continuous'
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  連續逐字稿模式
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('proofread')}
                title="送交大語言模型 (Gemini 4 Hydrogen) 檢查錯字、同音誤聽與字義修正"
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-cyan-950/70 hover:bg-cyan-900/80 border border-cyan-600/40 text-cyan-200 text-xs transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>AI 校對修正</span>
              </button>

              <button
                type="button"
                onClick={handleConvertToTraditional}
                title="一鍵將所有簡體字幕及重點摘要轉換為標準正體繁體中文"
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-indigo-950/70 hover:bg-indigo-900/80 border border-indigo-700/50 text-indigo-300 text-xs transition-colors"
              >
                {convertedFeedback ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                )}
                <span>{convertedFeedback ? '已轉為正體！' : '一鍵轉正體繁體'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const srt = generateSrtContent(project.segments);
                  handleCopy(srt, 'srt');
                }}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
              >
                {copiedType === 'srt' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>複製 SRT 內容</span>
              </button>
            </div>
          </div>

          {/* Cards Mode */}
          {subtitleMode === 'cards' ? (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2">
              {project.segments.map((seg, idx) => {
                const isActive = idx === activeSegmentIndex;
                const isEditing = editingSegmentId === seg.id;
                const matchesSearch =
                  !searchQuery || seg.text.toLowerCase().includes(searchQuery.toLowerCase());

                if (!matchesSearch) return null;

                return (
                  <div
                    key={seg.id}
                    ref={isActive ? activeSegmentRef : null}
                    onClick={() => handleSeek(seg.start)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer relative group ${
                      isActive
                        ? 'bg-indigo-950/60 border-indigo-500 shadow-lg shadow-indigo-500/10 ring-1 ring-indigo-400/40'
                        : 'bg-slate-950/50 border-slate-800/80 hover:border-slate-700 hover:bg-slate-950'
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-[11px] text-slate-500 font-bold">
                          #{seg.id}
                        </span>
                        <span
                          className={`font-mono px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            isActive
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {seg.startTimeStr} → {seg.endTimeStr}
                        </span>
                        {seg.speaker && (
                          <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[11px]">
                            {seg.speaker}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingSegmentId(seg.id);
                            setEditingText(seg.text);
                            setEditingSpeaker(seg.speaker || '');
                            setEditingStart(seg.start.toFixed(2));
                            setEditingEnd(seg.end.toFixed(2));
                          }}
                          className="p-1 hover:text-white text-slate-400"
                          title="編輯此句字幕與時間戳"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSeek(seg.start);
                          }}
                          className="p-1 hover:text-cyan-400 text-slate-400"
                          title="從此句開始播放"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Content */}
                    {isEditing ? (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="space-y-2 pt-1"
                      >
                        <textarea
                          rows={2}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="w-full bg-slate-900 border border-indigo-500 rounded-lg p-2 text-sm text-white focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              placeholder="說話者標記 (例如: 主講人)"
                              value={editingSpeaker}
                              onChange={(e) => setEditingSpeaker(e.target.value)}
                              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-300 w-36"
                            />
                            <div className="flex items-center space-x-1 text-xs text-slate-400">
                              <span>開始(秒)</span>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                value={editingStart}
                                onChange={(e) => setEditingStart(e.target.value)}
                                className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-cyan-300"
                              />
                              <span>→ 結束(秒)</span>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                value={editingEnd}
                                onChange={(e) => setEditingEnd(e.target.value)}
                                className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-cyan-300"
                              />
                            </div>
                          </div>
                          <div className="flex space-x-2">
                            <button
                              type="button"
                              onClick={() => setEditingSegmentId(null)}
                              className="px-3 py-1 rounded bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveSegment(seg.id)}
                              className="px-3 py-1 rounded bg-indigo-600 text-xs text-white hover:bg-indigo-500 font-semibold"
                            >
                              儲存
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p
                        className={`text-sm leading-relaxed ${
                          isActive ? 'text-white font-medium text-base' : 'text-slate-200'
                        }`}
                      >
                        {seg.text}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Continuous Text Mode */
            <div className="bg-slate-950/70 p-6 rounded-xl border border-slate-800 max-h-[600px] overflow-y-auto space-y-4">
              {project.segments.map((seg) => {
                const isActive = currentTime >= seg.start && currentTime <= seg.end;
                return (
                  <span
                    key={seg.id}
                    onClick={() => handleSeek(seg.start)}
                    className={`inline-block mr-2 cursor-pointer transition-all p-1 rounded ${
                      isActive
                        ? 'bg-indigo-600 text-white font-semibold shadow-sm'
                        : 'hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-500 mr-1 select-none">
                      [{secondsToDisplayTime(seg.start)}]
                    </span>
                    {seg.text}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 1.5: AI PROOFREADING & SEMANTIC CORRECTION ---------------- */}
      {activeTab === 'proofread' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h3 className="text-base font-bold text-white flex items-center space-x-2">
                  <Wand2 className="w-5 h-5 text-cyan-400" />
                  <span>AI 錯字與字義修正工作室</span>
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
                  預設模型：Gemini 4 Hydrogen
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                將轉錄結果送交大語言模型進行錯別字、同音誤聽、專有名詞與語意流暢度校對（配額滿時自動降級至 Gemini 3.8 / 3.7 / 3.5 Flash），並保留完整時間軸與對照審閱。
              </p>
            </div>

            {project.proofreadRecord?.previousSegments && (
              <button
                type="button"
                onClick={handleRestoreBeforeProofread}
                className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-amber-950/50 hover:bg-amber-900/60 border border-amber-500/40 text-amber-200 text-xs font-semibold transition-colors shrink-0 self-start md:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>還原至校對前版本</span>
              </button>
            )}
          </div>

          {/* Proofread Mode Selector */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300">選擇校對強度與模式</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'typo' as const,
                  title: '錯別字與同音誤聽修正',
                  desc: '僅修正語音辨識常見錯字、同音字與標點，最大程度保留原句口語用詞。',
                },
                {
                  id: 'semantic' as const,
                  title: '錯字＋字義流暢優化（推薦）',
                  desc: '依上下文修正誤聽字詞、詞義不通與專有名詞，兼顧準確度與閱讀順暢度。',
                },
                {
                  id: 'glossary' as const,
                  title: '專有名詞詞庫嚴格對齊',
                  desc: '以自訂詞彙清單為最高優先基準，強制將相近發音修正為指定術語與拼法。',
                },
              ].map((opt) => {
                const isSelected = proofreadMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setProofreadMode(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'bg-cyan-950/40 border-cyan-500 ring-1 ring-cyan-500/40 text-white'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center justify-between">
                      <span>{opt.title}</span>
                      {isSelected && <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Vocabulary & Extra Instructions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5">
                <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                <span>校對參考自訂詞彙（可延續轉譯前詞庫或臨時補充）</span>
              </label>
              <textarea
                rows={3}
                value={proofreadVocabText}
                onChange={(e) => setProofreadVocabText(e.target.value)}
                placeholder={'每行一個詞彙或以逗號分隔，例如：\nGemini 4 Hydrogen, Vertex AI\n輝達 => NVIDIA'}
                className="w-full bg-slate-950/90 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5">
                <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
                <span>額外校對指示（選填）</span>
              </label>
              <textarea
                rows={3}
                value={proofreadInstructions}
                onChange={(e) => setProofreadInstructions(e.target.value)}
                placeholder="例如：這是一場半導體製程技術會議，請將英文縮寫統一大寫（如 CoWoS、HBM3E），並維持台灣科技業用語習慣。"
                className="w-full bg-slate-950/90 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 leading-relaxed"
              />
            </div>
          </div>

          {/* Trigger Button & Last Record Meta */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-400">
              {project.proofreadRecord ? (
                <span className="inline-flex items-center space-x-1.5 text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>
                    上次已套用 {project.proofreadRecord.changesCount} 處修正（{project.proofreadRecord.modelUsed} ·{' '}
                    {new Date(project.proofreadRecord.proofreadAt).toLocaleString('zh-TW')}）
                  </span>
                </span>
              ) : (
                <span>共 {project.segments.length} 句字幕待檢查，送出後可先逐條審閱差異再決定是否套用。</span>
              )}
            </div>

            <button
              id="btn-run-ai-proofread"
              type="button"
              disabled={isProofreading || project.segments.length === 0}
              onClick={handleRunProofread}
              className={`flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg transition-all ${
                isProofreading || project.segments.length === 0
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white shadow-cyan-600/20'
              }`}
            >
              {isProofreading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {proofreadProgress && proofreadProgress.total > 1
                      ? `Gemini 4 Hydrogen 正在校對第 ${proofreadProgress.current} / ${proofreadProgress.total} 批...`
                      : 'Gemini 4 Hydrogen 正在逐句校對與字義分析...'}
                  </span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>送交 Gemini 4 Hydrogen 進行 AI 校對</span>
                </>
              )}
            </button>
          </div>

          {/* Inline Error & Success Banners */}
          {proofreadError && (
            <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-start space-x-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{proofreadError}</span>
            </div>
          )}

          {proofreadSuccessBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs flex items-start space-x-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{proofreadSuccessBanner}</span>
            </div>
          )}

          {/* Diff Review Panel */}
          {proofreadPreview && (
            <div className="space-y-4 pt-4 border-t border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950/70 p-4 rounded-xl border border-cyan-500/30">
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                    <span className="text-sm font-bold text-white">
                      校對完成：共偵測到 {proofreadPreview.changes.length} 處建議修正
                    </span>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/30 text-indigo-300">
                      實際使用模型：{proofreadPreview.modelUsed}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    勾選您想套用的項目，點擊「套用已勾選的修正」後將同步更新逐字稿、匯出字幕與 AI 內容摘要（並保留一鍵還原備份）。
                  </p>
                  <label className="inline-flex items-center space-x-2 pt-1.5 text-xs text-cyan-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSyncSummaryAfterProofread}
                      onChange={(e) => setAutoSyncSummaryAfterProofread(e.target.checked)}
                      className="rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>套用修正後自動同步重新生成「AI 深度內容摘要」與章節（推薦）</span>
                  </label>
                </div>

                {proofreadPreview.changes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const allChecked = proofreadPreview.changes.every((c) => selectedChangeIds[c.segmentId]);
                        const next: Record<number, boolean> = {};
                        proofreadPreview.changes.forEach((c) => {
                          next[c.segmentId] = !allChecked;
                        });
                        setSelectedChangeIds(next);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
                    >
                      {proofreadPreview.changes.every((c) => selectedChangeIds[c.segmentId]) ? '全部取消' : '全部勾選'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setProofreadPreview(null)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 text-xs transition-colors"
                    >
                      放棄預覽
                    </button>

                    <button
                      id="btn-apply-proofread"
                      type="button"
                      disabled={
                        isSyncingSummary ||
                        proofreadPreview.changes.filter((c) => selectedChangeIds[c.segmentId]).length === 0
                      }
                      onClick={handleApplyProofread}
                      className="flex items-center space-x-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold shadow-md transition-colors"
                    >
                      {isSyncingSummary ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>
                        套用已勾選的修正 (
                        {proofreadPreview.changes.filter((c) => selectedChangeIds[c.segmentId]).length} 項)
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {proofreadPreview.changes.length === 0 ? (
                <div className="p-8 rounded-xl bg-slate-950/60 border border-slate-800 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">目前逐字稿內容相當準確，無需修正！</p>
                  <p className="text-xs text-slate-400">
                    若需進一步統一特定術語，可在上方補充「自訂詞彙」或「額外校對指示」後重新校對。
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-2">
                  {proofreadPreview.changes.map((change) => {
                    const seg = project.segments.find((s) => s.id === change.segmentId);
                    const isChecked = Boolean(selectedChangeIds[change.segmentId]);

                    return (
                      <div
                        key={change.segmentId}
                        className={`p-4 rounded-xl border transition-all ${
                          isChecked
                            ? 'bg-slate-950/80 border-cyan-500/40'
                            : 'bg-slate-950/40 border-slate-800/70 opacity-65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <label className="flex items-center space-x-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedChangeIds((prev) => ({
                                  ...prev,
                                  [change.segmentId]: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 w-4 h-4 cursor-pointer"
                            />
                            <span className="font-mono text-xs font-bold text-slate-300">
                              #{change.segmentId}
                            </span>
                            {seg && (
                              <button
                                type="button"
                                onClick={() => handleSeek(seg.start)}
                                className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-indigo-600/30 text-cyan-300 transition-colors flex items-center space-x-1"
                                title="點擊跳轉至此句音訊核對原聲"
                              >
                                <Play className="w-3 h-3" />
                                <span>
                                  {seg.startTimeStr} → {seg.endTimeStr}
                                </span>
                              </button>
                            )}
                          </label>

                          {change.reason && (
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-200">
                              {change.reason}
                            </span>
                          )}
                        </div>

                        <div className="space-y-2 text-xs leading-relaxed">
                          <div className="p-2.5 rounded-lg bg-rose-950/35 border border-rose-500/25 text-rose-200/90">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 mr-2">
                              原文
                            </span>
                            <span className="line-through decoration-rose-400/70">{change.original}</span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-emerald-950/35 border border-emerald-500/30 text-emerald-100 font-medium">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 mr-2">
                              修正
                            </span>
                            <span>{change.corrected}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 2: MULTI-LANGUAGE TRANSLATION ---------------- */}
      {activeTab === 'translation' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          {translationError && (
            <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-start space-x-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{translationError}</span>
            </div>
          )}
          {/* Header & Language Select */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <Languages className="w-5 h-5 text-indigo-400" />
                <span>AI 多語言字幕翻譯引擎</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                精確對齊 SRT 時間戳，並支援雙語字幕對照與獨立譯文字幕匯出。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedLangCode}
                onChange={(e) => setSelectedLangCode(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.flag} {lang.name} ({lang.nativeName})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isTranslating}
                onClick={() => handleTranslate(selectedLangCode)}
                className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-md transition-all ${
                  isTranslating
                    ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/20'
                }`}
              >
                {isTranslating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {isTranslating
                    ? '分批翻譯進行中...'
                    : currentTranslation
                    ? '重新進行翻譯'
                    : '一鍵 AI 翻譯此語言'}
                </span>
              </button>
            </div>
          </div>

          {/* Live Batched Translation Progress */}
          {isTranslating && (
            <div className="p-4 rounded-xl bg-indigo-950/40 border border-indigo-500/30 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2 text-indigo-200 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                  <span>{translationStage || '正在分批翻譯字幕...'}</span>
                </div>
                {translationProgress && translationProgress.totalSegments > 0 && (
                  <span className="font-mono text-indigo-300 shrink-0 ml-2">
                    {Math.min(
                      100,
                      Math.round((translationProgress.completedSegments / translationProgress.totalSegments) * 100)
                    )}
                    % ({translationProgress.completedBatches}/{translationProgress.totalBatches} 批)
                  </span>
                )}
              </div>
              <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500"
                  style={{
                    width: `${
                      translationProgress && translationProgress.totalSegments > 0
                        ? Math.max(
                            5,
                            Math.min(
                              100,
                              Math.round(
                                (translationProgress.completedSegments / translationProgress.totalSegments) * 100
                              )
                            )
                          )
                        : 10
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Translation View */}
          {currentTranslation ? (
            <div className="space-y-4">
              {/* Controls */}
              <div className="flex items-center justify-between text-xs bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div className="flex items-center space-x-2">
                  <span className="text-slate-400">顯示模式:</span>
                  <button
                    type="button"
                    onClick={() => setTranslationDisplayMode('bilingual')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      translationDisplayMode === 'bilingual'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    雙語對照模式
                  </button>
                  <button
                    type="button"
                    onClick={() => setTranslationDisplayMode('translatedOnly')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      translationDisplayMode === 'translatedOnly'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    純譯文字幕
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      const transSegments = project.segments.map((seg) => {
                        const tSeg = currentTranslation.segments.find((s) => s.id === seg.id);
                        return { ...seg, translatedText: tSeg?.text || '' };
                      });
                      const transSrt = generateSrtContent(transSegments, { useTranslated: true });
                      downloadFile(
                        transSrt,
                        `${project.title || project.fileName}_${selectedLangCode}.srt`,
                        'text/plain'
                      );
                    }}
                    className="flex items-center space-x-1 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>下載 {currentTranslation.languageName} SRT</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const transSegments = project.segments.map((seg) => {
                        const tSeg = currentTranslation.segments.find((s) => s.id === seg.id);
                        return { ...seg, translatedText: tSeg?.text || '' };
                      });
                      const bilingualSrt = generateSrtContent(transSegments, { bilingual: true });
                      downloadFile(
                        bilingualSrt,
                        `${project.title || project.fileName}_bilingual_${selectedLangCode}.srt`,
                        'text/plain'
                      );
                    }}
                    className="flex items-center space-x-1 px-3 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>下載雙語 SRT</span>
                  </button>
                </div>
              </div>

              {/* Translated Segments List */}
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2">
                {project.segments.map((seg) => {
                  const tSeg = currentTranslation.segments.find((s) => s.id === seg.id);
                  const translatedText = tSeg ? tSeg.text : '(翻譯處理中或未翻譯)';
                  const isActive = currentTime >= seg.start && currentTime <= seg.end;

                  return (
                    <div
                      key={seg.id}
                      onClick={() => handleSeek(seg.start)}
                      className={`p-4 rounded-xl border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-indigo-950/60 border-indigo-500 shadow-md ring-1 ring-indigo-400/40'
                          : 'bg-slate-950/50 border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                        <span className="font-mono text-[11px] font-semibold text-cyan-400">
                          {seg.startTimeStr} → {seg.endTimeStr}
                        </span>
                        <span className="text-slate-500 font-mono text-[10px]">#{seg.id}</span>
                      </div>

                      {translationDisplayMode === 'bilingual' ? (
                        <div className="space-y-1.5">
                          <p className="text-xs text-slate-400 leading-relaxed">
                            <strong className="text-slate-300 mr-1">原文:</strong>
                            {seg.text}
                          </p>
                          <p className="text-sm font-semibold text-indigo-200 leading-relaxed">
                            <strong className="text-indigo-400 mr-1 font-mono text-xs">譯文:</strong>
                            {translatedText}
                          </p>
                        </div>
                      ) : (
                        <p className="text-sm font-semibold text-white leading-relaxed">
                          {translatedText}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="bg-slate-950/60 rounded-xl p-10 border border-slate-800 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-400 mx-auto flex items-center justify-center">
                <Languages className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">
                  尚未生成該語言的翻譯字幕
                </h4>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  點擊右上角「一鍵 AI 翻譯此語言」，Gemini 將自動將所有 SRT 字幕句翻譯為目標語言。
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleTranslate(selectedLangCode)}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                <Sparkles className="w-4 h-4" />
                <span>立即開始翻譯</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 3: AI SUMMARY & INSIGHTS ---------------- */}
      {activeTab === 'summary' && (
        <div className="space-y-6">
          {/* Summary Sync Action Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  <span>AI 深度內容摘要與章節分析</span>
                </h3>
                {project.proofreadRecord?.summarySynced && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                    已與校對後字幕同步
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                完成 AI 校對或手動修改字幕後，可隨時依據最新逐字稿與自訂詞彙重新同步摘要（預設使用 Gemini 4 Hydrogen）。
              </p>
            </div>

            <button
              id="btn-sync-summary"
              type="button"
              disabled={isSyncingSummary || project.segments.length === 0}
              onClick={() => handleRegenerateSummary(project)}
              className={`flex items-center justify-center space-x-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-md transition-all shrink-0 ${
                isSyncingSummary || project.segments.length === 0
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white shadow-cyan-600/20'
              }`}
            >
              {isSyncingSummary ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{summarySyncStage || '正在同步更新內容摘要...'}</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>依最新字幕重新同步摘要</span>
                </>
              )}
            </button>
          </div>

          {summarySyncError && (
            <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-start space-x-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{summarySyncError}</span>
            </div>
          )}

          {summarySyncNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs flex items-start space-x-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{summarySyncNotice}</span>
            </div>
          )}

          {project.summary ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: Executive Summary & Keypoints */}
              <div className="lg:col-span-2 space-y-6">
                {/* Executive Summary */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-white flex items-center space-x-2">
                      <FileText className="w-5 h-5 text-cyan-400" />
                      <span>📋 核心內容執行摘要</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(project.summary.executiveSummary, 'exec_summary')
                      }
                      className="text-xs text-slate-400 hover:text-white flex items-center space-x-1"
                    >
                      {copiedType === 'exec_summary' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>複製摘要</span>
                    </button>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
                    {project.summary.executiveSummary}
                  </p>
                </div>

                {/* Key Points */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3">
                  <h3 className="text-base font-bold text-white flex items-center space-x-2">
                    <Sparkles className="w-5 h-5 text-indigo-400" />
                    <span>💡 關鍵核心要點 (Key Takeaways)</span>
                  </h3>
                  <div className="space-y-2.5">
                    {project.summary.keyPoints.map((point, i) => (
                      <div
                        key={i}
                        className="flex items-start space-x-3 p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80"
                      >
                        <span className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center text-xs font-mono font-bold flex-shrink-0">
                          {i + 1}
                        </span>
                        <p className="text-sm text-slate-200 leading-relaxed pt-0.5">{point}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action Items */}
                {project.summary.actionItems && project.summary.actionItems.length > 0 && (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3">
                    <h3 className="text-base font-bold text-white flex items-center space-x-2">
                      <CheckSquare className="w-5 h-5 text-emerald-400" />
                      <span>🎯 待辦事項與行動清單 (Action Items)</span>
                    </h3>
                    <div className="space-y-2">
                      {project.summary.actionItems.map((action, i) => (
                        <div
                          key={i}
                          className="flex items-start space-x-3 p-3 rounded-xl bg-slate-950/40 border border-slate-800/60"
                        >
                          <input
                            type="checkbox"
                            className="mt-1 rounded border-slate-700 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                          />
                          <span className="text-sm text-slate-200 leading-relaxed">{action}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Chapters, Keywords & Meta */}
              <div className="space-y-6">
                {/* Chapters with timestamp jumping */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3">
                  <h3 className="text-base font-bold text-white flex items-center space-x-2">
                    <Bookmark className="w-5 h-5 text-amber-400" />
                    <span>⏱️ 主題章節時間軸</span>
                  </h3>
                  <p className="text-xs text-slate-400">點擊章節即可跳轉至該音訊時間點：</p>
                  <div className="space-y-2.5">
                    {project.summary.chapters.map((ch, i) => (
                      <div
                        key={i}
                        onClick={() => handleSeek(ch.timestamp)}
                        className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-indigo-500 hover:bg-indigo-950/20 transition-all cursor-pointer group"
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-mono text-cyan-400 font-semibold group-hover:text-cyan-300">
                            [{ch.timestampStr}]
                          </span>
                          <span className="text-[10px] text-slate-500 group-hover:text-slate-400">
                            跳轉播放 →
                          </span>
                        </div>
                        <h4 className="text-sm font-semibold text-white group-hover:text-indigo-200">
                          {ch.title}
                        </h4>
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">
                          {ch.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Keywords */}
                {project.summary.keywords && project.summary.keywords.length > 0 && (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      關鍵主題標籤
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {project.summary.keywords.map((kw, i) => (
                        <span
                          key={i}
                          className="px-3 py-1 rounded-lg bg-slate-950 border border-slate-800 text-indigo-300 text-xs font-medium"
                        >
                          #{kw}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tone and Audience */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-3 text-xs">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    風格與受眾分析
                  </h3>
                  <div className="space-y-2 text-slate-300">
                    <div>
                      <span className="text-slate-500">語氣風格: </span>
                      <span className="font-medium text-white">
                        {project.summary.toneAndSentiment || '專業、清晰'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">目標受眾: </span>
                      <span className="font-medium text-white">
                        {project.summary.targetAudience || '大眾與相關領域專業人員'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400">
              尚無 AI 摘要內容
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 4: EXPORT HUB ---------------- */}
      {activeTab === 'export' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center space-x-2">
              <Download className="w-5 h-5 text-indigo-400" />
              <span>多元格式匯出中心 (Export Hub)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              可個別下載 SRT 字幕、VTT、純文字逐字稿、完整 Markdown 報告，或一鍵打包 ZIP。
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* 1. SRT Subtitle */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center font-bold text-xs font-mono mb-3">
                  .SRT
                </div>
                <h3 className="text-sm font-bold text-white">標準 SRT 字幕檔</h3>
                <p className="text-xs text-slate-400 mt-1">
                  相容於 YouTube、Premiere Pro、Final Cut Pro、VLC 等剪輯與播放器。
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    const srt = generateSrtContent(project.segments);
                    downloadFile(srt, `${project.title || project.fileName}.srt`, 'text/plain');
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center justify-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下載原始語言 SRT</span>
                </button>

                {Object.keys(project.translations || {}).length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstLang = Object.keys(project.translations)[0];
                      const trans = project.translations[firstLang];
                      const transSegments = project.segments.map((seg) => {
                        const tSeg = trans.segments.find((s) => s.id === seg.id);
                        return { ...seg, translatedText: tSeg?.text || '' };
                      });
                      const bilingualSrt = generateSrtContent(transSegments, { bilingual: true });
                      downloadFile(
                        bilingualSrt,
                        `${project.title || project.fileName}_bilingual.srt`,
                        'text/plain'
                      );
                    }}
                    className="w-full py-2 px-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-xs font-semibold transition-colors flex items-center justify-center space-x-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>下載雙語對照 SRT</span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. WebVTT */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center font-bold text-xs font-mono mb-3">
                  .VTT
                </div>
                <h3 className="text-sm font-bold text-white">WebVTT 網頁字幕檔</h3>
                <p className="text-xs text-slate-400 mt-1">
                  適用於 HTML5 字幕標籤、線上串流影片播放與網頁播放器。
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const vtt = generateVttContent(project.segments);
                  downloadFile(vtt, `${project.title || project.fileName}.vtt`, 'text/vtt');
                }}
                className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center justify-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下載 WebVTT (.vtt)</span>
              </button>
            </div>

            {/* 3. TXT Transcript */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold text-xs font-mono mb-3">
                  .TXT
                </div>
                <h3 className="text-sm font-bold text-white">純文字逐字稿</h3>
                <p className="text-xs text-slate-400 mt-1">
                  支援含時間戳標記或純淨文字段落匯出。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const txt = generateTxtTranscript(project.segments, true);
                    downloadFile(
                      txt,
                      `${project.title || project.fileName}_with_time.txt`,
                      'text/plain'
                    );
                  }}
                  className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold transition-colors text-center"
                >
                  含時間戳 TXT
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const txt = generateTxtTranscript(project.segments, false);
                    downloadFile(
                      txt,
                      `${project.title || project.fileName}_clean.txt`,
                      'text/plain'
                    );
                  }}
                  className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-semibold transition-colors text-center"
                >
                  純文字 TXT
                </button>
              </div>
            </div>

            {/* 4. Markdown Full Report */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center font-bold text-xs font-mono mb-3">
                  .MD
                </div>
                <h3 className="text-sm font-bold text-white">Markdown 完整報告</h3>
                <p className="text-xs text-slate-400 mt-1">
                  整合檔案資訊、AI 摘要、核心要點、主題章節與完整逐字稿。
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const md = generateMarkdownReport(project);
                  downloadFile(md, `${project.title || project.fileName}_report.md`, 'text/markdown');
                }}
                className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center justify-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下載 Markdown (.md)</span>
              </button>
            </div>

            {/* 5. JSON Raw Data */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center font-bold text-xs font-mono mb-3">
                  .JSON
                </div>
                <h3 className="text-sm font-bold text-white">結構化資料檔</h3>
                <p className="text-xs text-slate-400 mt-1">
                  完整包含時間數值、章節清單、翻譯陣列與語音中繼資料。
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const json = JSON.stringify(project, null, 2);
                  downloadFile(json, `${project.title || project.fileName}_data.json`, 'application/json');
                }}
                className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors flex items-center justify-center space-x-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下載 JSON 檔</span>
              </button>
            </div>

            {/* 6. One-Click Complete ZIP Bundle */}
            <div className="bg-gradient-to-br from-indigo-950/60 via-slate-950 to-indigo-950/40 border border-indigo-500/40 rounded-xl p-5 flex flex-col justify-between space-y-4 shadow-lg">
              <div>
                <div className="w-10 h-10 rounded-xl bg-indigo-500 text-white flex items-center justify-center mb-3 shadow-md">
                  <Archive className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-white">一鍵打包全部檔案</h3>
                <p className="text-xs text-indigo-200/80 mt-1">
                  一次下載包含 SRT、VTT、TXT、MD、JSON 與所有翻譯字幕的壓縮包。
                </p>
              </div>

              <button
                type="button"
                onClick={() => downloadAllInZip(project)}
                className="w-full py-2.5 px-3 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/30 flex items-center justify-center space-x-2"
              >
                <Download className="w-4 h-4" />
                <span>下載完整 ZIP 壓縮包</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB 5: CHUNK DETAILS (if >30m) ---------------- */}
      {activeTab === 'chunks' && project.isChunked && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div>
            <h3 className="text-base font-bold text-white flex items-center space-x-2">
              <Scissors className="w-5 h-5 text-amber-400" />
              <span>長音檔分段切割紀錄與時長監控</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              音訊總時長為 <span className="text-white font-mono">{formatAudioTime(project.duration)}</span>。系統已依據設定的 <span className="text-amber-300 font-semibold">{project.chunkDurationMinutes || 3} 分鐘</span> 切割週期將音訊切片轉錄，並進行全域時間戳無縫拼接。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(project.chunksMeta || []).map((chunk) => (
              <div
                key={chunk.chunkIndex}
                className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-300">
                    片段 #{chunk.chunkIndex + 1}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-semibold">
                    轉錄完成
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-300">
                  {secondsToDisplayTime(chunk.startSeconds)} → {secondsToDisplayTime(chunk.endSeconds)}
                </div>
                <div className="text-xs text-slate-400">
                  片段長度: {formatAudioTime(chunk.durationSeconds)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
