export function ComingSoon({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">{title}</h1>
      <p className="max-w-xl text-stone-600">{description}</p>
      <p className="mt-6 inline-block rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
        Σε ανάπτυξη
      </p>
    </div>
  );
}
