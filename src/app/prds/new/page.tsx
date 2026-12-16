import { NewPrdForm } from "@/components/new-prd-form";
import { modelAcceptsFiles, modelAcceptsImages } from "@/lib/attachments/model";

export default async function NewPrdPage() {
  const [imagesEnabled, pdfEnabled] = await Promise.all([modelAcceptsImages(), modelAcceptsFiles()]);
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">New PRD</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Paste a mostly complete PRD. The reviewer opens with its biggest concerns, then you can argue back.
      </p>
      <NewPrdForm imagesEnabled={imagesEnabled} pdfEnabled={pdfEnabled} />
    </>
  );
}
