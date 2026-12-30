import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * DTO untuk `POST /api/chat`.
 * Sengaja TIDAK menerima field `role` dari client agar peran pengguna
 * selalu berasal dari JWT terverifikasi (atau `guest` jika belum login).
 */
export class ChatRequestDto {
  @IsString({ message: 'Pertanyaan harus berupa teks.' })
  @IsNotEmpty({ message: 'Pertanyaan tidak boleh kosong.' })
  @MinLength(2, { message: 'Pertanyaan minimal 2 karakter.' })
  @MaxLength(1000, { message: 'Pertanyaan maksimal 1000 karakter.' })
  question!: string;
}
