import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AiService, type UploadedImageFile } from '../ai/ai.service.js';
import { saveUploadedImage } from '../common/save-uploaded-image.js';
import { isFruitSupportedByModel } from '../common/supported-fruits.js';
import { AgentLog } from '../database/entities/agent-log.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { LotDraft } from '../database/entities/lot-draft.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { InvestasiService } from '../investasi/investasi.service.js';
import type { RabItemDto } from '../investasi/dto/create-investasi.dto.js';
import { normalizeLelangGrade } from '../lelang/lelang.service.js';
import { AgentLotDto } from './dto/agent-lot.dto.js';
import { AgentRabDto } from './dto/agent-rab.dto.js';

export const MAX_AGENT_STEPS = 8;

interface ToolTrace {
  tool: string;
  input: unknown;
  output: unknown;
}

interface GeminiFunctionCall {
  name: string;
  args?: Record<string, unknown>;
}

interface GeminiPart {
  text?: string;
  functionCall?: GeminiFunctionCall;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);
  private readonly geminiApiKey: string;
  private readonly geminiModel: string;

  constructor(
    @InjectRepository(LotDraft)
    private readonly lotDraftRepo: Repository<LotDraft>,
    @InjectRepository(Lelang)
    private readonly lelangRepo: Repository<Lelang>,
    @InjectRepository(AgentLog)
    private readonly agentLogRepo: Repository<AgentLog>,
    @InjectRepository(Users)
    private readonly usersRepo: Repository<Users>,
    private readonly aiService: AiService,
    private readonly investasiService: InvestasiService,
    private readonly configService: ConfigService,
  ) {
    this.geminiApiKey = (
      this.configService.get<string>('GEMINI_API_KEY') ?? ''
    ).trim();
    this.geminiModel = (
      this.configService.get<string>('GEMINI_MODEL') ?? 'gemini-2.0-flash'
    ).trim();
  }

  private async ensurePetani(petaniId: string): Promise<Users> {
    const petani = await this.usersRepo.findOne({ where: { id: petaniId } });
    if (!petani) {
      throw new NotFoundException('Petani tidak ditemukan.');
    }
    if (petani.role !== 'petani') {
      throw new ForbiddenException(
        'Hanya petani terverifikasi yang dapat menggunakan agen pendamping.',
      );
    }
    return petani;
  }

  async runLotAgent(
    petaniId: string,
    dto: AgentLotDto,
    file: UploadedImageFile | undefined,
  ) {
    await this.ensurePetani(petaniId);

    const traces: ToolTrace[] = [];
    let grade: 'GOOD' | 'BAD' | null = null;
    let confidence: number | null = null;
    let gradeNote: string | null = null;
    let detectedFruit: string | null = null;
    let sumberGrade: 'AI_MODEL' | 'AGENT_RECOMMENDATION' | 'MANUAL_PETANI' =
      'AI_MODEL';

    const requestedKomoditas = dto.komoditas?.trim() || null;
    const isOutsideModel = requestedKomoditas
      ? !isFruitSupportedByModel(requestedKomoditas)
      : false;

    if (isOutsideModel) {
      if (dto.grade) {
        grade = normalizeLelangGrade(dto.grade);
        sumberGrade = 'MANUAL_PETANI';
        gradeNote =
          'Penilaian sendiri oleh petani (komoditas di luar 6 buah model AI).';
      } else if (dto.deskripsi_kondisi?.trim()) {
        const desc = dto.deskripsi_kondisi.toLowerCase();
        const looksBad = /busuk|memar|rusak|cacat|kecil|kusam|layu/.test(desc);
        grade = looksBad ? 'BAD' : 'GOOD';
        sumberGrade = 'AGENT_RECOMMENDATION';
        gradeNote =
          'Rekomendasi agen dari deskripsi petani (perkiraan penilaian sendiri, bukan hasil AI).';
      }
    } else if (file) {
      const ai = await this.aiService.classifyFruit(file);
      grade = normalizeLelangGrade(ai.grade, ai.quality);
      confidence = ai.confidence ?? 0;
      gradeNote = ai.grade_note ?? null;
      detectedFruit = ai.fruit ?? null;
      traces.push({
        tool: 'klasifikasi_grade',
        input: { filename: file.originalname, size: file.size },
        output: {
          fruit: detectedFruit,
          grade,
          confidence,
          grade_note: gradeNote,
        },
      });
    }

    const komoditas = requestedKomoditas || detectedFruit || null;
    const missingFields: string[] = [];
    if (!grade) {
      missingFields.push(
        isOutsideModel
          ? 'grade (GOOD/BAD) atau deskripsi_kondisi buah (penilaian sendiri)'
          : 'foto hasil panen untuk penilaian mutu',
      );
    }
    if (!komoditas) missingFields.push('nama komoditas');
    if (!dto.jumlah_kg) missingFields.push('jumlah_kg (berat dalam kg)');
    if (!dto.harga_awal) missingFields.push('harga_awal (Rp)');
    if (!dto.durasi_jam) missingFields.push('durasi_jam (durasi lelang)');

    if (missingFields.length > 0) {
      const question = `Untuk menyiapkan draf lelang, mohon lengkapi: ${missingFields.join(', ')}.`;
      traces.push({
        tool: 'tanya_petani',
        input: { missingFields },
        output: { question },
      });

      const log = await this.agentLogRepo.save(
        this.agentLogRepo.create({
          petani_id: petaniId,
          workflow: 'lot_draft',
          provider: 'fallback',
          steps_count: Math.min(traces.length, MAX_AGENT_STEPS),
          tool_calls: traces,
          user_message: dto.pesan?.trim() || 'Buat draf lelang',
          agent_reply: question,
          target_id: null,
        }),
      );

      return {
        status: 'NEEDS_INPUT',
        missing_fields: missingFields,
        message: question,
        klasifikasi: grade
          ? { fruit: detectedFruit, grade, confidence, grade_note: gradeNote }
          : null,
        draft: null,
        steps_used: log.steps_count,
      };
    }

    const fotoPath = file ? await saveUploadedImage(file, 'lelang') : null;

    const draft = await this.lotDraftRepo.save(
      this.lotDraftRepo.create({
        petani_id: petaniId,
        komoditas,
        jumlah_kg: Number(dto.jumlah_kg),
        harga_awal: Number(dto.harga_awal),
        grade,
        confidence_score: confidence,
        durasi_jam: Number(dto.durasi_jam),
        catatan_ai: gradeNote,
        foto_path: fotoPath,
        is_outside_model: isOutsideModel,
        sumber_grade: sumberGrade,
        status: 'DRAFT',
      }),
    );

    traces.push({
      tool: 'simpan_draf',
      input: {
        komoditas,
        jumlah_kg: dto.jumlah_kg,
        harga_awal: dto.harga_awal,
        grade,
        durasi_jam: dto.durasi_jam,
      },
      output: { draft_id: draft.id, status: draft.status },
    });

    const reply = `Draf lelang untuk ${komoditas} (${dto.jumlah_kg} kg, grade ${grade}) berhasil disimpan sebagai DRAFT. Silakan tinjau dan publikasikan jika sudah sesuai.`;

    await this.agentLogRepo.save(
      this.agentLogRepo.create({
        petani_id: petaniId,
        workflow: 'lot_draft',
        provider: 'fallback',
        steps_count: Math.min(traces.length, MAX_AGENT_STEPS),
        tool_calls: traces,
        user_message: dto.pesan?.trim() || 'Buat draf lelang',
        agent_reply: reply,
        target_id: draft.id,
      }),
    );

    return {
      status: 'DRAFT_CREATED',
      message: reply,
      draft,
      steps_used: traces.length,
    };
  }

  async findMyLotDrafts(petaniId: string) {
    return this.lotDraftRepo.find({
      where: { petani_id: petaniId },
      order: { created_at: 'DESC' },
    });
  }

  async publishLotDraft(draftId: string, petaniId: string) {
    const draft = await this.lotDraftRepo.findOne({ where: { id: draftId } });
    if (!draft) {
      throw new NotFoundException('Draf lot lelang tidak ditemukan.');
    }
    if (draft.petani_id !== petaniId) {
      throw new ForbiddenException(
        'Anda tidak memiliki izin mempublikasikan draf ini.',
      );
    }
    if (draft.status !== 'DRAFT') {
      throw new BadRequestException('Draf ini sudah dipublikasikan.');
    }
    if (
      !draft.komoditas ||
      !draft.jumlah_kg ||
      !draft.harga_awal ||
      !draft.grade ||
      !draft.durasi_jam
    ) {
      throw new BadRequestException(
        'Data draf belum lengkap untuk dipublikasikan.',
      );
    }

    const lelang = await this.lelangRepo.save(
      this.lelangRepo.create({
        petani: { id: petaniId } as Users,
        komoditas: draft.komoditas,
        jumlah_kg: Number(draft.jumlah_kg),
        harga_awal: Number(draft.harga_awal),
        grade: draft.grade,
        confidence_score: draft.confidence_score ?? null,
        predicted_price: null,
        durasi_jam: Number(draft.durasi_jam),
        foto_path: draft.foto_path ?? null,
        is_outside_model: draft.is_outside_model ?? false,
        sumber_grade: draft.sumber_grade ?? 'AI_MODEL',
        status: 'ACTIVE',
      }),
    );

    draft.status = 'PUBLISHED';
    await this.lotDraftRepo.save(draft);

    return {
      message: 'Draf lot berhasil dipublikasikan menjadi lelang aktif.',
      lelang,
      draft_id: draft.id,
    };
  }

  async runRabAgent(petaniId: string, dto: AgentRabDto) {
    await this.ensurePetani(petaniId);

    const traces: ToolTrace[] = [];
    const komoditas = dto.komoditas?.trim() || this.extractKomoditas(dto.pesan);
    const luasLahan = dto.luas_lahan_ha ?? 1;

    if (!komoditas) {
      const question =
        'Komoditas apa yang akan ditanam dan berapa luas lahannya (dalam hektar)? Informasi ini diperlukan untuk menyusun rincian RAB investasi.';
      traces.push({
        tool: 'tanya_petani',
        input: { pesan: dto.pesan },
        output: { question },
      });

      await this.agentLogRepo.save(
        this.agentLogRepo.create({
          petani_id: petaniId,
          workflow: 'rab_investasi',
          provider: 'fallback',
          steps_count: 1,
          tool_calls: traces,
          user_message: dto.pesan,
          agent_reply: question,
          target_id: null,
        }),
      );

      return {
        status: 'NEEDS_INPUT',
        missing_fields: ['komoditas'],
        message: question,
        rab_items: [],
        total_rab: 0,
        investasi_draft: null,
        steps_used: 1,
      };
    }

    const llmResult = this.geminiApiKey
      ? await this.tryGenerateRabWithGemini(dto, komoditas, luasLahan, traces)
      : null;

    const rabItems =
      llmResult?.rabItems ??
      this.buildDefaultRabItems(komoditas, luasLahan, dto.target_dana);
    const provider = llmResult ? 'gemini' : 'fallback';
    const totalRab = rabItems.reduce(
      (sum, item) => sum + item.jumlah * item.harga_satuan,
      0,
    );

    traces.push({
      tool: 'hitung_rab',
      input: { komoditas, luas_lahan_ha: luasLahan, target_dana: dto.target_dana },
      output: { item_count: rabItems.length, total_rab: totalRab },
    });

    let investasiDraft: unknown = null;
    if (dto.simpan_draf !== false) {
      investasiDraft = await this.investasiService.create(petaniId, {
        judul:
          dto.judul?.trim() ||
          `Investasi Budidaya ${komoditas} (${luasLahan} Ha)`,
        komoditas,
        luas_lahan_ha: luasLahan,
        deskripsi:
          llmResult?.ringkasan ||
          `Rencana Anggaran Biaya (RAB) budidaya ${komoditas} untuk lahan ${luasLahan} Ha.`,
        estimasi_panen_hari: dto.estimasi_panen_hari ?? 90,
        bagi_hasil_persen: dto.bagi_hasil_persen ?? 20,
        rab_items: rabItems,
      });

      traces.push({
        tool: 'simpan_draf_rab',
        input: { komoditas, total_rab: totalRab },
        output: {
          investasi_id: (investasiDraft as { id: string }).id,
          status: 'DRAFT',
        },
      });
    }

    const reply =
      llmResult?.ringkasan ||
      `Draf RAB untuk ${komoditas} (${luasLahan} Ha) berhasil disusun dengan ${rabItems.length} item dan total anggaran Rp ${totalRab.toLocaleString('id-ID')}. Silakan tinjau di halaman Buka Investasi sebelum dipublikasikan.`;

    const stepsCount = Math.min(traces.length, MAX_AGENT_STEPS);
    await this.agentLogRepo.save(
      this.agentLogRepo.create({
        petani_id: petaniId,
        workflow: 'rab_investasi',
        provider,
        steps_count: stepsCount,
        tool_calls: traces,
        user_message: dto.pesan,
        agent_reply: reply,
        target_id: investasiDraft
          ? (investasiDraft as { id: string }).id
          : null,
      }),
    );

    return {
      status: investasiDraft ? 'DRAFT_CREATED' : 'RAB_GENERATED',
      provider,
      message: reply,
      komoditas,
      luas_lahan_ha: luasLahan,
      total_rab: totalRab,
      rab_items: rabItems,
      investasi_draft: investasiDraft,
      steps_used: stepsCount,
    };
  }

  private extractKomoditas(pesan: string): string | null {
    const known = [
      'mangga',
      'jeruk',
      'apel',
      'pisang',
      'jambu',
      'pepaya',
      'padi',
      'jagung',
      'cabai',
      'tomat',
      'melon',
      'semangka',
    ];
    const lower = pesan.toLowerCase();
    const found = known.find((item) => lower.includes(item));
    return found ? found.charAt(0).toUpperCase() + found.slice(1) : null;
  }

  private buildDefaultRabItems(
    komoditas: string,
    luasHa: number,
    targetDana?: number,
  ): RabItemDto[] {
    const baseItems: RabItemDto[] = [
      {
        kategori: 'bibit',
        nama_item: `Bibit Unggul ${komoditas}`,
        jumlah: Math.max(1, Math.round(100 * luasHa)),
        satuan: 'batang/paket',
        harga_satuan: 15000,
        catatan: 'Estimasi kebutuhan bibit sesuai luas lahan',
      },
      {
        kategori: 'pupuk',
        nama_item: 'Pupuk Organik & NPK',
        jumlah: Math.max(1, Math.round(10 * luasHa)),
        satuan: 'karung',
        harga_satuan: 150000,
        catatan: 'Pemupukan dasar dan susulan',
      },
      {
        kategori: 'pestisida',
        nama_item: 'Pengendalian Hama & Penyakit',
        jumlah: Math.max(1, Math.round(4 * luasHa)),
        satuan: 'liter',
        harga_satuan: 125000,
      },
      {
        kategori: 'tenaga_kerja',
        nama_item: 'Tenaga Kerja Olah Lahan & Perawatan',
        jumlah: Math.max(1, Math.round(20 * luasHa)),
        satuan: 'HOK',
        harga_satuan: 100000,
      },
      {
        kategori: 'peralatan',
        nama_item: 'Perawatan Irigasi & Perlengkapan Panen',
        jumlah: 1,
        satuan: 'paket',
        harga_satuan: Math.round(500000 * luasHa),
      },
    ];

    if (targetDana && targetDana > 0) {
      const currentTotal = baseItems.reduce(
        (sum, item) => sum + item.jumlah * item.harga_satuan,
        0,
      );
      if (currentTotal > 0) {
        const scale = targetDana / currentTotal;
        return baseItems.map((item) => ({
          kategori: item.kategori,
          nama_item: item.nama_item,
          jumlah: item.jumlah,
          satuan: item.satuan,
          harga_satuan: Math.max(1000, Math.round(item.harga_satuan * scale)),
          catatan: item.catatan,
        }));
      }
    }

    return baseItems;
  }

  private async tryGenerateRabWithGemini(
    dto: AgentRabDto,
    komoditas: string,
    luasLahan: number,
    traces: ToolTrace[],
  ): Promise<{ rabItems: RabItemDto[]; ringkasan: string } | null> {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.geminiModel)}:generateContent?key=${encodeURIComponent(this.geminiApiKey)}`;
      const prompt = [
        'Anda adalah Agen Pendamping Petani PANENNARA yang membantu menyusun RAB investasi pertanian.',
        'Susun rincian RAB dalam format JSON valid tanpa markdown: {"ringkasan": "...", "rab_items": [{"kategori": "bibit|pupuk|pestisida|tenaga_kerja|peralatan|lainnya", "nama_item": "...", "jumlah": number, "satuan": "...", "harga_satuan": number, "catatan": "..."}]}.',
        `Komoditas: ${komoditas}`,
        `Luas lahan (Ha): ${luasLahan}`,
        dto.target_dana ? `Target dana (Rp): ${dto.target_dana}` : '',
        `Permintaan petani: ${dto.pesan}`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        this.logger.warn(`Gemini API gagal: HTTP ${response.status}`);
        return null;
      }

      const data = (await response.json()) as GeminiResponse;
      const rawText =
        data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '';
      const parsed = JSON.parse(rawText) as {
        ringkasan?: string;
        rab_items?: RabItemDto[];
      };

      if (!Array.isArray(parsed.rab_items) || parsed.rab_items.length === 0) {
        return null;
      }

      traces.push({
        tool: 'llm_susun_rab',
        input: { model: this.geminiModel },
        output: { items: parsed.rab_items.length },
      });

      return {
        rabItems: parsed.rab_items,
        ringkasan:
          parsed.ringkasan ??
          `Draf RAB ${komoditas} berhasil disusun oleh agen.`,
      };
    } catch (error) {
      this.logger.warn(`Fallback ke template RAB karena: ${String(error)}`);
      return null;
    }
  }
}
