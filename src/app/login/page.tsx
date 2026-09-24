import { LoginForm } from "./login-form";

export const metadata = { title: "Σύνδεση · Xenaki CRM" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-stone-100 px-4">
      <div className="w-full max-w-sm rounded-lg border border-stone-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">Xenaki Ceramic Art & Design</h1>
        <p className="mb-6 text-sm text-stone-500">Σύνδεση στο CRM</p>
        <LoginForm />
      </div>
    </main>
  );
}
