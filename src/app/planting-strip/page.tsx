import Link from "next/link";
import PlantingStripChecker from "@/components/PlantingStripChecker";

export default function PlantingStripPage() {
  return (
    <main className="min-h-dvh bg-[#faf8f4] px-5 py-10 text-stone-900">
      <div className="mx-auto max-w-3xl space-y-6">
        <nav className="flex flex-wrap gap-5 text-sm" aria-label="Site">
          <Link href="/" className="text-emerald-800 underline">Ask Seattle</Link>
          <Link href="/map" className="text-emerald-800 underline">Map of reports</Link>
        </nav>
        <header>
          <p className="font-medium text-emerald-800">Seattle planting strips</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Room for a raised bed?</h1>
          <p className="mt-3 text-stone-600">Find your frontage, inspect the city inventory, and screen an onsite strip-width measurement against SDOT&apos;s 6-foot minimum. This is not a permit or city approval.</p>
        </header>
        <PlantingStripChecker />
      </div>
    </main>
  );
}
