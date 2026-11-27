import { PasswordResetPage } from "../login/password-reset-page";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : null;
  return <PasswordResetPage mode="reset" token={token} />;
}
