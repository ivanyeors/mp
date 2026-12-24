import { BlogFilters } from "@/components/blog/blog-filters";

export default function BlogHubLayout({ children, topics }: { children: React.ReactNode; topics: React.ReactNode }) {
    return (
        <div className="space-y-12">
            <section className="text-center max-w-3xl mx-auto mb-12">
                <h1 className="text-5xl font-extrabold tracking-tight mb-6 mt-12">
                    Explore <span className="text-primary">Mpillow</span> Blogs
                </h1>
                <p className="text-xl text-muted-foreground">
                    Expert advice, sleep science, and guides on finding the perfect customizable pillow for your needs.
                </p>
            </section>

            <BlogFilters>{topics}</BlogFilters>

            {children}
        </div>
    );
}
