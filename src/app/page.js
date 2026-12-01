import StartActions from "@/components/StartActions";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg">
        <div className="mb-10 text-center">
          <div className="mb-5 flex justify-center gap-1.5" aria-hidden="true">
            {["#EE352E", "#00933C", "#B933AD", "#0039A6", "#FF6319", "#FCCC0A"].map((c) => (
              <span key={c} className="h-3 w-3 rounded-full" style={{ background: c }} />
            ))}
          </div>
          <h1 className="text-4xl font-bold tracking-tight">NYC Subway Editor</h1>
          <p className="mt-3 text-base text-neutral-500 dark:text-neutral-400">
            Draw new lines, add stations, and reshape the subway however you&apos;d like.
          </p>
        </div>
        <StartActions />
      </div>
    </main>
  );
}
