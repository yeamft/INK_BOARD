import { useCreateBoard } from '@/features/dashboard/queries';
import { PageHeader } from '@/features/dashboard/page-header';
import { TEMPLATES, type Template, type TemplateCategory } from './catalog';
import { TemplatePreview } from './template-preview';

const CATEGORIES: readonly TemplateCategory[] = ['Think', 'Plan', 'Build', 'Teach and present'];

export function TemplatesPage() {
  return (
    <>
      <title>Templates · InkFlow</title>
      <PageHeader title="Templates" />
      {CATEGORIES.map((category) => (
        <section key={category} className="mb-8">
          <h2 className="mb-3 text-[15px] font-semibold">{category}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
            {TEMPLATES.filter((t) => t.category === category).map((t) => <TemplateCard key={t.id} template={t} />)}
          </div>
        </section>
      ))}
    </>
  );
}

export function TemplateCard({ template }: { template: Template }) {
  const create = useCreateBoard();
  return (
    <button type="button" disabled={create.isPending} title={template.hint}
      onClick={() => create.mutate({ name: template.id === 'blank' ? 'Untitled board' : template.name, background: template.background, elements: template.build() })}
      className="group text-left">
      <span className="block overflow-hidden rounded-xl border border-line bg-surface transition-colors group-hover:border-primary"><TemplatePreview template={template} /></span>
      <span className="mt-2 block font-medium">{template.name}</span>
      <span className="block truncate text-xs text-muted">{template.hint}</span>
    </button>
  );
}
