import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { AudioUploader } from './components/AudioUploader';
import { ProcessingView, ProcessingStep } from './components/ProcessingView';
import { TranscriptDetailView } from './components/TranscriptDetailView';
import { ApiSettingsModal } from './components/ApiSettingsModal';
import { PlatformStatusBar } from './components/PlatformStatusBar';
import {
  TranscriptionProject,
  AudioChunkMeta,
  SUPPORTED_LANGUAGES,
  ApiConfig,
} from './types';
import {
  getAllProjects,
  saveProjectToDB,
  deleteProjectFromDB,
  deleteMultipleProjectsFromDB,
  clearAllProjectsFromDB,
  saveAudioBlob,
  getAudioBlob,
} from './utils/db';
import {
  fileToBase64,
  sliceAudioFile,
  optimizeAudioFile,
  extractAudioFromVideo,
  isVideoFile,
} from './utils/audioUtils';

const API_CONFIG_STORAGE_KEY = 'audioscribe_custom_api_config';

export default function App() {
  const [currentView, setCurrentView] = useState<'dashboard' | 'uploader' | 'detail'>('dashboard');
  const [projects, setProjects] = useState<TranscriptionProject[]>([]);
  const [selectedProject, setSelectedProject] = useState<TranscriptionProject | null>(null);
  const [activeAudioBlob, setActiveAudioBlob] = useState<Blob | null>(null);

  // Custom API Key & Model Type State (Separated for Google AI Studio and Agent Platform)
  const [apiConfig, setApiConfig] = useState<ApiConfig>({
    apiKey: '',
    geminiApiKey: '',
    agentPlatformKey: '',
    platform: 'gemini_api',
  });
  const [isApiSettingsOpen, setIsApiSettingsOpen] = useState<boolean>(false);

  // Processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingFileName, setProcessingFileName] = useState<string>('');
  const [isChunkedProcessing, setIsChunkedProcessing] = useState<boolean>(false);
  const [chunkProgress, setChunkProgress] = useState<{ current: number; total: number } | undefined>(undefined);
  const [processingSteps, setProcessingSteps] = useState<ProcessingStep[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [processingError, setProcessingError] = useState<string | null>(null);

  // Load projects & saved API config from storage on startup
  useEffect(() => {
    loadProjects();
    try {
      const savedConfig = localStorage.getItem(API_CONFIG_STORAGE_KEY);
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        setApiConfig({
          ...parsed,
          platform: parsed.platform || 'gemini_api',
          geminiApiKey: parsed.geminiApiKey || (parsed.platform === 'gemini_api' ? parsed.apiKey : ''),
          agentPlatformKey: parsed.agentPlatformKey || (parsed.platform === 'agent_platform' ? parsed.apiKey : ''),
        });
      }
    } catch (e) {
      console.warn('Failed to load saved API config from localStorage:', e);
    }
  }, []);

  const handleSaveApiConfig = (newConfig: ApiConfig) => {
    setApiConfig(newConfig);
    try {
      localStorage.setItem(API_CONFIG_STORAGE_KEY, JSON.stringify(newConfig));
    } catch (e) {
      console.warn('Failed to save API config to localStorage:', e);
    }
  };

  const handleClearApiConfig = () => {
    const emptyConfig: ApiConfig = {
      apiKey: '',
      geminiApiKey: '',
      agentPlatformKey: '',
      platform: 'gemini_api',
    };
    setApiConfig(emptyConfig);
    try {
      localStorage.removeItem(API_CONFIG_STORAGE_KEY);
    } catch (e) {
      console.warn('Failed to clear API config from localStorage:', e);
    }
  };

  // Helper to build headers with custom API key & platform routing if present
  const getRequestHeaders = () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const activePlatform = apiConfig.platform || 'gemini_api';
    const activeKey =
      activePlatform === 'agent_platform'
        ? (apiConfig.agentPlatformKey || apiConfig.apiKey || '')
        : (apiConfig.geminiApiKey || apiConfig.apiKey || '');

    if (activeKey.trim()) {
      headers['x-gemini-api-key'] = activeKey.trim();
    }
    if (apiConfig.geminiApiKey?.trim()) {
      headers['x-ai-studio-key'] = apiConfig.geminiApiKey.trim();
    }
    if (apiConfig.agentPlatformKey?.trim()) {
      headers['x-agent-platform-key'] = apiConfig.agentPlatformKey.trim();
    }
    headers['x-platform-type'] = activePlatform;

    if (activePlatform === 'agent_platform') {
      if (apiConfig.gcpProjectId) {
        headers['x-gcp-project-id'] = apiConfig.gcpProjectId;
      }
      if (apiConfig.gcpLocation) {
        headers['x-gcp-location'] = apiConfig.gcpLocation;
      }
    }
    return headers;
  };

  // Helper to safely parse API responses without leaking raw HTML error pages
  const parseApiResponse = async (
    res: Response
  ): Promise<{ ok: boolean; data?: any; error?: string; isAuthError?: boolean; status?: number }> => {
    const text = await res.text();
    let parsedJson: any = null;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      // Not valid JSON
    }

    if (res.ok && parsedJson) {
      return { ok: true, data: parsedJson, status: res.status };
    }

    if (res.status === 413) {
      return {
        ok: false,
        status: 413,
        error: '單一音訊片段容量過大 (HTTP 413)，請將「音訊切割單位長度」調小（建議 3～5 分鐘）後再試。',
        isAuthError: false,
      };
    }

    const statusText = res.statusText ? ` ${res.statusText}` : '';
    const fallbackStatusMsg = `伺服器回應錯誤 (${res.status}${statusText})`;
    const rawError = parsedJson?.error || parsedJson?.message;
    const isHtml = text.trimStart().startsWith('<');
    const errorMessage =
      rawError ||
      (text && !isHtml ? text : fallbackStatusMsg) ||
      '請求失敗';

    const isAuthError =
      parsedJson?.isAuthError ||
      res.status === 403 ||
      res.status === 401 ||
      errorMessage.includes('API_KEY_SERVICE_BLOCKED') ||
      errorMessage.includes('PERMISSION_DENIED') ||
      errorMessage.includes('API key') ||
      errorMessage.includes('金鑰');

    return {
      ok: false,
      error: errorMessage,
      isAuthError,
      status: res.status,
    };
  };

  // Helper to safely execute and parse JSON API calls without throwing on HTML/text errors
  const safeApiPost = async (
    endpoint: string,
    body: any
  ): Promise<{ ok: boolean; data?: any; error?: string; isAuthError?: boolean; status?: number }> => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
      });
      return await parseApiResponse(res);
    } catch (err: any) {
      return {
        ok: false,
        error: err.message || '無法連線至後端伺服器，請稍後再試。',
        isAuthError: false,
      };
    }
  };

  // Helper to run AI Summary via async job queue (prevents 502/504 timeouts during upstream model cascade)
  const safeApiPostSummary = async (
    body: any,
    onStageUpdate?: (stage: string, elapsedSec?: number) => void
  ): Promise<{ ok: boolean; data?: any; error?: string; isAuthError?: boolean; status?: number }> => {
    try {
      const submitRes = await fetch('/api/summarize-job', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
      });

      if (submitRes.status === 404) {
        return await safeApiPost('/api/summarize', body);
      }

      const submitParsed = await parseApiResponse(submitRes);
      if (!submitParsed.ok) {
        return submitParsed;
      }

      const jobId: string | undefined = submitParsed.data?.jobId;
      if (!jobId) {
        return submitParsed;
      }

      if (submitParsed.data?.stage) {
        onStageUpdate?.(submitParsed.data.stage, 0);
      }

      const startMs = Date.now();
      const maxWaitMs = 240_000;
      let consecutiveErrors = 0;

      while (Date.now() - startMs < maxWaitMs) {
        await new Promise((r) => setTimeout(r, 1500));
        try {
          const pollRes = await fetch(`/api/summarize-job/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            cache: 'no-store',
          });

          if (pollRes.status === 404) {
            return await safeApiPost('/api/summarize', body);
          }

          if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504 || pollRes.status === 429) {
            consecutiveErrors++;
            if (consecutiveErrors <= 6) {
              await new Promise((r) => setTimeout(r, Math.min(4000, consecutiveErrors * 1000)));
              continue;
            }
            return { ok: false, status: pollRes.status, error: `查詢摘要進度暫時忙碌 (${pollRes.status})` };
          }

          const pollParsed = await parseApiResponse(pollRes);
          if (!pollParsed.ok) {
            consecutiveErrors++;
            if (consecutiveErrors <= 4 && !pollParsed.isAuthError) continue;
            return pollParsed;
          }

          consecutiveErrors = 0;
          const pollData = pollParsed.data;
          if (pollData?.status === 'processing') {
            if (pollData.stage) onStageUpdate?.(pollData.stage, pollData.elapsedSec);
            continue;
          }
          if (pollData?.status === 'completed') {
            return { ok: true, data: pollData.result, status: 200 };
          }
          if (pollData?.status === 'failed') {
            return {
              ok: false,
              error: pollData.error || 'AI 摘要生成失敗',
              isAuthError: Boolean(pollData.isAuthError),
              status: pollData.httpStatus || 500,
            };
          }
        } catch (pollErr: any) {
          consecutiveErrors++;
          if (consecutiveErrors <= 6) {
            await new Promise((r) => setTimeout(r, Math.min(4000, consecutiveErrors * 1000)));
            continue;
          }
          return { ok: false, error: pollErr?.message || '查詢摘要進度時網路中斷' };
        }
      }

      return { ok: false, status: 504, error: '摘要生成等待逾時，請稍後點擊「依最新字幕重新同步摘要」' };
    } catch (err: any) {
      return {
        ok: false,
        error: err.message || '無法連線至後端伺服器，請稍後再試。',
        isAuthError: false,
      };
    }
  };

  // Helper to run Batched Subtitle Translation via async job queue
  const safeApiPostTranslation = async (
    body: any,
    onStageUpdate?: (stage: string, elapsedSec?: number) => void
  ): Promise<{ ok: boolean; data?: any; error?: string; isAuthError?: boolean; status?: number }> => {
    try {
      const submitRes = await fetch('/api/translate-job', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
      });

      if (submitRes.status === 404) {
        return await safeApiPost('/api/translate-subtitles', body);
      }

      const submitParsed = await parseApiResponse(submitRes);
      if (!submitParsed.ok) {
        return submitParsed;
      }

      const jobId: string | undefined = submitParsed.data?.jobId;
      if (!jobId) {
        return submitParsed;
      }

      if (submitParsed.data?.stage) {
        onStageUpdate?.(submitParsed.data.stage, 0);
      }

      const startMs = Date.now();
      const maxWaitMs = 600_000;
      let consecutiveErrors = 0;

      while (Date.now() - startMs < maxWaitMs) {
        await new Promise((r) => setTimeout(r, 1500));
        try {
          const pollRes = await fetch(`/api/translate-job/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            cache: 'no-store',
          });

          if (pollRes.status === 404) {
            return await safeApiPost('/api/translate-subtitles', body);
          }

          if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504 || pollRes.status === 429) {
            consecutiveErrors++;
            if (consecutiveErrors <= 6) {
              await new Promise((r) => setTimeout(r, Math.min(4000, consecutiveErrors * 1000)));
              continue;
            }
            return { ok: false, status: pollRes.status, error: `查詢翻譯進度暫時忙碌 (${pollRes.status})` };
          }

          const pollParsed = await parseApiResponse(pollRes);
          if (!pollParsed.ok) {
            consecutiveErrors++;
            if (consecutiveErrors <= 4 && !pollParsed.isAuthError) continue;
            return pollParsed;
          }

          consecutiveErrors = 0;
          const pollData = pollParsed.data;
          if (pollData?.status === 'processing') {
            if (pollData.stage) onStageUpdate?.(pollData.stage, pollData.elapsedSec);
            continue;
          }
          if (pollData?.status === 'completed') {
            return { ok: true, data: pollData.result, status: 200 };
          }
          if (pollData?.status === 'failed') {
            return {
              ok: false,
              error: pollData.error || '字幕翻譯失敗',
              isAuthError: Boolean(pollData.isAuthError),
              status: pollData.httpStatus || 500,
            };
          }
        } catch (pollErr: any) {
          consecutiveErrors++;
          if (consecutiveErrors <= 6) {
            await new Promise((r) => setTimeout(r, Math.min(4000, consecutiveErrors * 1000)));
            continue;
          }
          return { ok: false, error: pollErr?.message || '查詢翻譯進度時網路中斷' };
        }
      }

      return { ok: false, status: 504, error: '字幕翻譯等待逾時，請稍後於翻譯分頁重試。' };
    } catch (err: any) {
      return {
        ok: false,
        error: err.message || '無法連線至後端伺服器，請稍後再試。',
        isAuthError: false,
      };
    }
  };

  // Helper to upload raw binary audio Blob via async job queue (eliminates Cloud Run / proxy 502/504 timeouts)
  const safeApiPostAudio = async (
    audioBlob: Blob,
    params: {
      mimeType: string;
      languageHint?: string;
      offsetSeconds?: number;
      audioDuration?: number;
      generateSummary?: boolean;
      fileName?: string;
      customVocabulary?: string[];
    },
    onStageUpdate?: (stage: string, elapsedSec?: number) => void
  ): Promise<{ ok: boolean; data?: any; error?: string; isAuthError?: boolean; status?: number }> => {
    const qs = new URLSearchParams();
    if (params.mimeType) qs.set('mimeType', params.mimeType);
    if (params.languageHint) qs.set('languageHint', params.languageHint);
    if (typeof params.offsetSeconds === 'number') qs.set('offsetSeconds', String(params.offsetSeconds));
    if (typeof params.audioDuration === 'number') qs.set('audioDuration', String(params.audioDuration));
    if (typeof params.generateSummary === 'boolean') qs.set('generateSummary', String(params.generateSummary));
    if (params.fileName) qs.set('fileName', params.fileName);

    const buildUploadHeaders = () => {
      const headers = getRequestHeaders();
      headers['Content-Type'] = 'application/octet-stream';
      if (params.customVocabulary && params.customVocabulary.length > 0) {
        headers['x-custom-vocabulary'] = encodeURIComponent(params.customVocabulary.join('\n'));
      }
      return headers;
    };

    const runSyncFallback = async () => {
      try {
        onStageUpdate?.('正在進行語音辨識與逐字時間軸對齊...');
        const syncRes = await fetch(`/api/transcribe?${qs.toString()}`, {
          method: 'POST',
          headers: buildUploadHeaders(),
          body: audioBlob,
        });
        return await parseApiResponse(syncRes);
      } catch (err: any) {
        return {
          ok: false,
          error: err.message || '音訊上傳失敗或網路中斷，請稍後再試。',
          isAuthError: false,
        };
      }
    };

    try {
      const submitRes = await fetch(`/api/transcribe-job?${qs.toString()}`, {
        method: 'POST',
        headers: buildUploadHeaders(),
        body: audioBlob,
      });

      if (submitRes.status === 404) {
        return await runSyncFallback();
      }

      const submitParsed = await parseApiResponse(submitRes);
      if (!submitParsed.ok) {
        return submitParsed;
      }

      const jobId: string | undefined = submitParsed.data?.jobId;
      if (!jobId) {
        return submitParsed;
      }

      if (submitParsed.data?.stage) {
        onStageUpdate?.(submitParsed.data.stage, 0);
      }

      const pollStartMs = Date.now();
      const maxPollWaitMs = 360_000; // 6 minutes safety ceiling per chunk
      let consecutivePollErrors = 0;

      while (Date.now() - pollStartMs < maxPollWaitMs) {
        await new Promise((resolve) => setTimeout(resolve, 1500));

        try {
          const pollRes = await fetch(`/api/transcribe-job/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            cache: 'no-store',
          });

          // If a multi-instance deployment routed the poll to another instance without this job, fallback cleanly
          if (pollRes.status === 404) {
            return await runSyncFallback();
          }

          if (pollRes.status === 502 || pollRes.status === 503 || pollRes.status === 504 || pollRes.status === 429) {
            consecutivePollErrors++;
            if (consecutivePollErrors <= 6) {
              await new Promise((resolve) => setTimeout(resolve, Math.min(4000, consecutivePollErrors * 1000)));
              continue;
            }
            return {
              ok: false,
              status: pollRes.status,
              error: `伺服器輪詢暫時忙碌 (${pollRes.status})，請稍後再試。`,
              isAuthError: false,
            };
          }

          const pollParsed = await parseApiResponse(pollRes);
          if (!pollParsed.ok) {
            consecutivePollErrors++;
            if (consecutivePollErrors <= 4 && !pollParsed.isAuthError) {
              continue;
            }
            return pollParsed;
          }

          consecutivePollErrors = 0;
          const pollData = pollParsed.data;

          if (pollData?.status === 'processing') {
            if (pollData.stage) {
              onStageUpdate?.(pollData.stage, pollData.elapsedSec);
            }
            continue;
          }

          if (pollData?.status === 'completed') {
            return {
              ok: true,
              data: pollData.result,
              status: 200,
            };
          }

          if (pollData?.status === 'failed') {
            return {
              ok: false,
              error: pollData.error || '語音轉錄失敗',
              isAuthError: Boolean(pollData.isAuthError),
              status: pollData.httpStatus || 500,
            };
          }
        } catch (pollErr: any) {
          consecutivePollErrors++;
          if (consecutivePollErrors <= 6) {
            await new Promise((resolve) => setTimeout(resolve, Math.min(4000, consecutivePollErrors * 1000)));
            continue;
          }
          return {
            ok: false,
            error: pollErr?.message || '查詢轉錄進度時網路中斷，請稍後再試。',
            isAuthError: false,
          };
        }
      }

      return {
        ok: false,
        status: 504,
        error: '單一音訊片段轉錄等待逾時，請調小「音訊切割單位長度」後再試。',
        isAuthError: false,
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err.message || '音訊上傳失敗或網路中斷，請稍後再試。',
        isAuthError: false,
      };
    }
  };

  const loadProjects = async () => {
    try {
      const list = await getAllProjects();
      setProjects(list);
    } catch (err) {
      console.error('Error loading projects:', err);
    }
  };

  // Open a project in Studio Detail View
  const handleOpenProject = async (project: TranscriptionProject) => {
    setSelectedProject(project);
    try {
      const blob = await getAudioBlob(project.id);
      setActiveAudioBlob(blob);
    } catch {
      setActiveAudioBlob(null);
    }
    setCurrentView('detail');
  };

  // Delete single project
  const handleDeleteProject = async (id: string) => {
    await deleteProjectFromDB(id);
    await loadProjects();
    if (selectedProject?.id === id) {
      setSelectedProject(null);
      setCurrentView('dashboard');
    }
  };

  // Batch delete multiple projects
  const handleDeleteMultipleProjects = async (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    await deleteMultipleProjectsFromDB(ids);
    await loadProjects();
    if (selectedProject && ids.includes(selectedProject.id)) {
      setSelectedProject(null);
      setCurrentView('dashboard');
    }
  };

  // Clear all projects
  const handleClearAllProjects = async () => {
    await clearAllProjectsFromDB();
    await loadProjects();
    setSelectedProject(null);
    setCurrentView('dashboard');
  };

  // Update existing project
  const handleUpdateProject = async (updated: TranscriptionProject) => {
    setSelectedProject(updated);
    await saveProjectToDB(updated);
    await loadProjects();
  };

  // ---------------- TRANSCRIPTION PIPELINE ----------------

  const handleStartProcessing = async (config: {
    audioFile: File | Blob;
    fileName: string;
    mimeType: string;
    duration: number;
    isOver30Minutes: boolean;
    languageHint: string;
    targetTranslationLang?: string;
    generateSummary: boolean;
    chunkDurationMinutes?: number;
    customVocabulary?: string[];
  }) => {
    const {
      audioFile,
      fileName,
      mimeType,
      duration,
      isOver30Minutes,
      languageHint,
      targetTranslationLang,
      generateSummary,
      chunkDurationMinutes = 3,
      customVocabulary,
    } = config;

    const chunkDurationSec = Math.max(30, Math.round(chunkDurationMinutes * 60));
    const shouldChunk = isOver30Minutes || duration > chunkDurationSec || audioFile.size > 8 * 1024 * 1024;

    setIsProcessing(true);
    setProcessingFileName(fileName);
    setIsChunkedProcessing(shouldChunk);
    setProcessingError(null);
    setCurrentStepIndex(0);

    const isVideo = isVideoFile(audioFile) || isVideoFile(fileName);

    // Build initial steps
    const initialSteps: ProcessingStep[] = [
      {
        id: 'inspect',
        label: '檔案長度偵測與格式分析',
        status: 'in_progress',
        detail: `長度約 ${Math.round(duration)} 秒${isVideo ? ' (偵測到視訊檔案)' : ''}${shouldChunk ? ` (啟用自訂 ${chunkDurationMinutes} 分鐘分段切割)` : ''}`,
      },
      ...(isVideo
        ? [
            {
              id: 'extract_audio',
              label: 'MP4 視訊純音軌抽取 (排除畫面減少 90% 體積)',
              status: 'waiting' as const,
              detail: 'Web Audio 正在解碼並分離視訊與 16kHz 高保真純音訊',
            },
          ]
        : []),
      ...(shouldChunk
        ? [
            {
              id: 'slice',
              label: `音訊智能分段切割 (自訂每段 ${chunkDurationMinutes} 分鐘)`,
              status: 'waiting' as const,
              detail: `利用 16kHz 高保真降採樣將長音訊切割為 ${chunkDurationMinutes} 分鐘片段`,
            },
          ]
        : []),
      {
        id: 'transcribe',
        label: 'Gemini Transcribe 1 語音辨識與逐字時間軸對齊',
        status: 'waiting',
        detail: '以原生逐字時間戳直接組裝 SRT 字幕（必要時自動切換 Gemini 3.5 + VAD 備援）',
      },
      {
        id: 'summary',
        label: 'AI 核心摘要、重點與主題章節萃取',
        status: 'waiting',
        detail: '提取執行摘要、條列式核心要點與待辦清單',
      },
      ...(targetTranslationLang
        ? [
            {
              id: 'translate',
              label: `多語言字幕翻譯 (${SUPPORTED_LANGUAGES.find((l) => l.code === targetTranslationLang)?.name || targetTranslationLang})`,
              status: 'waiting' as const,
              detail: '對齊時間戳生成雙語與翻譯字幕檔',
            },
          ]
        : []),
    ];

    setProcessingSteps(initialSteps);

    const updateStep = (
      stepId: string,
      status: 'waiting' | 'in_progress' | 'completed' | 'error',
      detail?: string
    ) => {
      setProcessingSteps((prev) =>
        prev.map((s) => (s.id === stepId ? { ...s, status, detail: detail || s.detail } : s))
      );
    };

    try {
      // Step 1: Complete Inspect
      updateStep('inspect', 'completed');
      let stepIdx = 1;
      setCurrentStepIndex(stepIdx);

      let workingAudioFile: File | Blob = audioFile;
      let workingDuration = duration;

      // Video Extraction Step
      if (isVideo) {
        updateStep('extract_audio', 'in_progress', '正在從視訊檔案中分離純音軌並封裝為 16kHz WAV...');
        const extracted = await extractAudioFromVideo(audioFile, (pct, msg) => {
          updateStep('extract_audio', 'in_progress', msg);
        });
        workingAudioFile = extracted.audioBlob;
        workingDuration = extracted.duration;
        updateStep(
          'extract_audio',
          'completed',
          `成功抽取音訊！純音訊時長 ${Math.round(workingDuration)} 秒，已完全排除影像畫面`
        );
        stepIdx++;
        setCurrentStepIndex(stepIdx);
      }

      const projectId = `proj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      let allSegments: any[] = [];
      let combinedTranscript = '';
      let finalSummary: any = null;
      let chunksMeta: AudioChunkMeta[] = [];
      let usedEngine: string | undefined;

      // If over chunking threshold or large audio, slice audio into custom duration chunks (16kHz mono = ~5.7MB for 3min)
      if (shouldChunk) {
        updateStep('slice', 'in_progress', `正在利用 Web Audio 進行高保真 16kHz 降採樣與分段切割 (每段 ${chunkDurationMinutes} 分鐘)...`);
        const slices = await sliceAudioFile(workingAudioFile, chunkDurationSec, (pct, cur, total) => {
          setChunkProgress({ current: cur, total });
          updateStep('slice', 'in_progress', `正在切割片段 ${cur} / ${total} (${pct}%)`);
        });

        updateStep('slice', 'completed', `成功完成 ${slices.length} 個片段切割 (每段 ${chunkDurationMinutes} 分鐘)`);
        stepIdx++;
        setCurrentStepIndex(stepIdx);

        // Process each chunk with pacing and resilient retry
        updateStep('transcribe', 'in_progress', `正在轉錄片段 1 / ${slices.length}...`);
        
        let globalSegmentId = 1;
        for (let i = 0; i < slices.length; i++) {
          const slice = slices[i];
          setChunkProgress({ current: i + 1, total: slices.length });
          updateStep(
            'transcribe',
            'in_progress',
            `正在上傳並轉錄片段 ${i + 1} / ${slices.length} (時間戳: ${Math.round(slice.startSec)}s ~ ${Math.round(slice.endSec)}s)...`
          );

          // Pacing delay between chunk API calls to prevent 429 quota bursts
          if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, 800));
          }

          let apiResult: any = null;
          let chunkAttempt = 0;
          const maxChunkAttempts = 3;

          while (chunkAttempt < maxChunkAttempts) {
            chunkAttempt++;
            apiResult = await safeApiPostAudio(
              slice.blob,
              {
                mimeType: 'audio/wav',
                languageHint,
                offsetSeconds: slice.startSec,
                audioDuration: slice.duration,
                generateSummary: false,
                fileName,
                customVocabulary,
              },
              (stage, elapsedSec) => {
                const timeHint = typeof elapsedSec === 'number' && elapsedSec > 0 ? ` (${elapsedSec}s)` : '';
                updateStep('transcribe', 'in_progress', `片段 ${i + 1} / ${slices.length}：${stage}${timeHint}`);
              }
            );

            if (apiResult.ok) {
              break;
            }

            if (apiResult.isAuthError) {
              setIsApiSettingsOpen(true);
              throw new Error(`片段 ${i + 1} 授權未通過: ${apiResult.error || '請確認 API 金鑰是否有效且具備存取權限'}`);
            }

            if (apiResult.status === 413) {
              throw new Error(`片段 ${i + 1} 轉錄失敗: ${apiResult.error}`);
            }

            if (chunkAttempt < maxChunkAttempts) {
              const waitTime = chunkAttempt * 2000;
              const retryReason =
                apiResult.status === 429
                  ? '遭遇速率限制'
                  : `伺服器暫時回應異常 (${apiResult.status || '網路'})`;
              updateStep(
                'transcribe',
                'in_progress',
                `片段 ${i + 1} ${retryReason}，將於 ${waitTime / 1000} 秒後自動重試 (第 ${chunkAttempt}/${maxChunkAttempts} 次)...`
              );
              await new Promise((resolve) => setTimeout(resolve, waitTime));
            }
          }

          if (!apiResult || !apiResult.ok) {
            throw new Error(`片段 ${i + 1} 轉錄失敗: ${apiResult?.error || '伺服器無回應'}`);
          }

          const data = apiResult.data;
          if (data.engineUsed) {
            usedEngine = data.engineUsed;
          }
          combinedTranscript += (combinedTranscript ? '\n\n' : '') + (data.fullTranscript || '');

          const remappedSegments = (data.segments || []).map((seg: any) => ({
            ...seg,
            id: globalSegmentId++,
          }));

          allSegments.push(...remappedSegments);

          chunksMeta.push({
            chunkIndex: i,
            totalChunks: slices.length,
            startSeconds: slice.startSec,
            endSeconds: slice.endSec,
            durationSeconds: slice.duration,
            status: 'completed',
          });

          if (!finalSummary && data.summary) {
            finalSummary = data.summary;
          }
        }

        const engineSummaryText =
          usedEngine === 'gemini-transcribe-1'
            ? 'Gemini Transcribe 1 原生逐字時間戳'
            : usedEngine === 'gemini-3.5-transcribe-vad'
            ? '備援引擎 Gemini 3.5 Transcribe + VAD 短窗'
            : 'Gemini 語音引擎';
        updateStep('transcribe', 'completed', `全體 ${slices.length} 個片段轉錄完成（${engineSummaryText}，共 ${allSegments.length} 條字幕）`);
      } else {
        // Single chunk process with binary upload, async polling & resilient retries
        updateStep('transcribe', 'in_progress', 'Gemini Transcribe 1 正在進行語音轉錄與逐字時間戳對齊...');
        const optimized = await optimizeAudioFile(workingAudioFile);

        let apiResult: any = null;
        let singleAttempt = 0;
        const maxSingleAttempts = 3;

        while (singleAttempt < maxSingleAttempts) {
          singleAttempt++;
          apiResult = await safeApiPostAudio(
            optimized.blob,
            {
              mimeType: optimized.mimeType,
              languageHint,
              offsetSeconds: 0,
              audioDuration: workingDuration,
              generateSummary: false,
              fileName,
              customVocabulary,
            },
            (stage, elapsedSec) => {
              const timeHint = typeof elapsedSec === 'number' && elapsedSec > 0 ? ` (${elapsedSec}s)` : '';
              updateStep('transcribe', 'in_progress', `${stage}${timeHint}`);
            }
          );

          if (apiResult.ok) {
            break;
          }

          if (apiResult.isAuthError) {
            setIsApiSettingsOpen(true);
            throw new Error(apiResult.error || 'API 授權未通過');
          }

          if (apiResult.status === 413) {
            throw new Error(apiResult.error || '音訊檔案超過上限');
          }

          if (singleAttempt < maxSingleAttempts) {
            const waitTime = singleAttempt * 2000;
            const retryReason =
              apiResult.status === 429
                ? '遭遇速率限制'
                : `伺服器暫時回應異常 (${apiResult.status || '網路'})`;
            updateStep(
              'transcribe',
              'in_progress',
              `${retryReason}，將於 ${waitTime / 1000} 秒後自動重試 (第 ${singleAttempt}/${maxSingleAttempts} 次)...`
            );
            await new Promise((resolve) => setTimeout(resolve, waitTime));
          }
        }

        if (!apiResult || !apiResult.ok) {
          throw new Error(apiResult?.error || '語音轉錄失敗');
        }

        const data = apiResult.data;
        usedEngine = data.engineUsed;
        combinedTranscript = data.fullTranscript || '';
        allSegments = data.segments || [];
        finalSummary = data.summary;

        const singleEngineLabel =
          usedEngine === 'gemini-transcribe-1'
            ? `Gemini Transcribe 1 原生逐字對齊${data.nativeWordCount ? `（${data.nativeWordCount} 詞）` : ''}`
            : usedEngine === 'gemini-3.5-transcribe-vad'
            ? '備援引擎 Gemini 3.5 Transcribe + VAD 短窗對齊'
            : 'Gemini 語音引擎';
        updateStep('transcribe', 'completed', `轉錄完成（${singleEngineLabel}），產出 ${allSegments.length} 條 SRT 字幕句`);
      }

      // Step: Summary (always runs over the COMPLETE assembled timeline via async /api/summarize-job)
      stepIdx++;
      setCurrentStepIndex(stepIdx);
      if (generateSummary && (allSegments.length > 0 || combinedTranscript)) {
        updateStep('summary', 'in_progress', 'Gemini 4 Hydrogen 正在通篇分析核心論點、行動建議與時間軸章節...');
        const sumResult = await safeApiPostSummary(
          {
            transcript: combinedTranscript,
            segments: allSegments,
            customVocabulary,
            language: 'zh-TW',
            fileName,
          },
          (stage, elapsedSec) => {
            const timeHint = typeof elapsedSec === 'number' && elapsedSec > 0 ? ` (${elapsedSec}s)` : '';
            updateStep('summary', 'in_progress', `${stage}${timeHint}`);
          }
        );
        if (sumResult.ok && sumResult.data?.summary) {
          finalSummary = sumResult.data.summary;
          const modelLabel = sumResult.data.modelUsed ? `（${sumResult.data.modelUsed}）` : '';
          updateStep('summary', 'completed', `AI 深度內容摘要與時間軸章節生成完成${modelLabel}`);
        } else {
          finalSummary = null;
          updateStep(
            'summary',
            'completed',
            `摘要模型暫時忙碌（${sumResult.error || '請稍後於專案頁點選「依最新字幕重新同步摘要」'}）`
          );
        }
      } else {
        updateStep('summary', 'completed', generateSummary ? '無可分析的語音文字內容' : '已依設定略過 AI 摘要');
      }

      // Step: Translation if requested (batched async job queue)
      const translationsMap: Record<string, any> = {};
      if (targetTranslationLang) {
        stepIdx++;
        setCurrentStepIndex(stepIdx);
        const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === targetTranslationLang);
        const langName = langObj?.name || targetTranslationLang;
        updateStep('translate', 'in_progress', `正在分批翻譯為 ${langName}（共 ${allSegments.length} 句）...`);

        try {
          const transResult = await safeApiPostTranslation(
            {
              segments: allSegments,
              targetLanguage: targetTranslationLang,
              targetLanguageName: langName,
              customVocabulary,
              fileName,
            },
            (stage, elapsedSec) => {
              const timeHint = typeof elapsedSec === 'number' && elapsedSec > 0 ? ` (${elapsedSec}s)` : '';
              updateStep('translate', 'in_progress', `${stage}${timeHint}`);
            }
          );

          if (transResult.ok && transResult.data) {
            translationsMap[targetTranslationLang] = transResult.data;
            const modelLabel = transResult.data.modelUsed ? `（${transResult.data.modelUsed}）` : '';
            updateStep('translate', 'completed', `已產出 ${langName} 字幕翻譯${modelLabel}`);
          } else {
            updateStep(
              'translate',
              'completed',
              `翻譯暫時未完成（${transResult.error || '可於專案翻譯分頁點擊重新翻譯'}）`
            );
          }
        } catch (transErr) {
          console.warn('Initial translation warning:', transErr);
          updateStep('translate', 'completed', '初始翻譯暫時略過，可於專案翻譯分頁重新觸發');
        }
      }

      // Save Project
      const newProject: TranscriptionProject = {
        id: projectId,
        title: fileName.replace(/\.[^/.]+$/, ''),
        fileName,
        fileSize: workingAudioFile.size,
        mimeType: workingAudioFile.type || mimeType || 'audio/wav',
        duration: workingDuration,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        status: 'completed',
        isChunked: shouldChunk || chunksMeta.length > 1,
        chunkDurationMinutes: shouldChunk ? chunkDurationMinutes : undefined,
        chunksMeta: shouldChunk ? chunksMeta : undefined,
        sourceLanguage: languageHint,
        transcriptionEngine: usedEngine,
        customVocabulary: customVocabulary && customVocabulary.length > 0 ? customVocabulary : undefined,
        fullTranscript: combinedTranscript,
        segments: allSegments,
        summary: finalSummary,
        translations: translationsMap,
      };

      // Save to IndexedDB
      await saveProjectToDB(newProject);
      await saveAudioBlob(projectId, workingAudioFile);
      await loadProjects();

      // Open detail view
      setSelectedProject(newProject);
      setActiveAudioBlob(workingAudioFile);
      setIsProcessing(false);
      setCurrentView('detail');
    } catch (error: any) {
      console.error('Processing pipeline error:', error);
      const errMsg = error.message || '轉錄流程失敗，請檢查音訊或稍後重試。';
      setProcessingError(errMsg);
      if (
        errMsg.includes('API_KEY_SERVICE_BLOCKED') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('API key') ||
        errMsg.includes('403') ||
        errMsg.includes('401')
      ) {
        setIsApiSettingsOpen(true);
      }
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* Top Navigation */}
      <Navbar
        currentTab={currentView}
        onNavigate={(tab) => setCurrentView(tab)}
        totalProjectsCount={projects.length}
        apiConfig={apiConfig}
        onOpenApiSettings={() => setIsApiSettingsOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Real-time Platform & Endpoint Health Status Bar */}
        {!isProcessing && (
          <PlatformStatusBar
            apiConfig={apiConfig}
            onOpenSettings={() => setIsApiSettingsOpen(true)}
            onUpdateConfig={handleSaveApiConfig}
          />
        )}

        {isProcessing ? (
          <ProcessingView
            fileName={processingFileName}
            isChunked={isChunkedProcessing}
            chunkProgress={chunkProgress}
            steps={processingSteps}
            currentStepIndex={currentStepIndex}
            error={processingError}
            onRetry={() => setIsProcessing(false)}
            onCancel={() => setIsProcessing(false)}
            onOpenApiSettings={() => setIsApiSettingsOpen(true)}
          />
        ) : currentView === 'dashboard' ? (
          <Dashboard
            projects={projects}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            onDeleteMultipleProjects={handleDeleteMultipleProjects}
            onClearAllProjects={handleClearAllProjects}
            onNewTranscription={() => setCurrentView('uploader')}
          />
        ) : currentView === 'uploader' ? (
          <AudioUploader
            onStartProcessing={handleStartProcessing}
            isProcessing={isProcessing}
            apiConfig={apiConfig}
            onOpenApiSettings={() => setIsApiSettingsOpen(true)}
          />
        ) : currentView === 'detail' && selectedProject ? (
          <TranscriptDetailView
            project={selectedProject}
            audioBlob={activeAudioBlob}
            apiConfig={apiConfig}
            onBack={() => setCurrentView('dashboard')}
            onUpdateProject={handleUpdateProject}
            onRetranscribe={
              activeAudioBlob
                ? () => {
                    handleStartProcessing({
                      audioFile: activeAudioBlob,
                      fileName: selectedProject.fileName,
                      mimeType: activeAudioBlob.type || selectedProject.mimeType || 'audio/wav',
                      duration: selectedProject.duration,
                      isOver30Minutes: selectedProject.duration > 1800,
                      languageHint: selectedProject.sourceLanguage || 'zh-TW',
                      generateSummary: true,
                      chunkDurationMinutes: selectedProject.chunkDurationMinutes || 3,
                      customVocabulary: selectedProject.customVocabulary,
                    });
                  }
                : undefined
            }
          />
        ) : (
          <Dashboard
            projects={projects}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            onDeleteMultipleProjects={handleDeleteMultipleProjects}
            onClearAllProjects={handleClearAllProjects}
            onNewTranscription={() => setCurrentView('uploader')}
          />
        )}
      </main>

      {/* API Key & Model Settings Modal */}
      <ApiSettingsModal
        isOpen={isApiSettingsOpen}
        onClose={() => setIsApiSettingsOpen(false)}
        apiConfig={apiConfig}
        onSaveConfig={handleSaveApiConfig}
        onClearConfig={handleClearApiConfig}
      />

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/80 py-6 text-center text-xs text-slate-500">
        <p>
          AudioScribe & Subtitle Studio · Powered by Gemini Transcribe 1 (Backup: Gemini 3.5 Transcribe + VAD) & Gemini 4 Hydrogen · SRT / VTT / TXT / Markdown 匯出
        </p>
      </footer>
    </div>
  );
}
