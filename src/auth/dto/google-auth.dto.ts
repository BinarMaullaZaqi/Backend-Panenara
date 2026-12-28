import { IsNotEmpty, IsString } from 'class-validator';

export class GoogleAuthDto {
  @IsNotEmpty({ message: 'Google ID token wajib dikirim' })
  @IsString({ message: 'Google ID token harus berupa teks' })
  idToken: string;
}
