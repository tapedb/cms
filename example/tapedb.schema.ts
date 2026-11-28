import { schema } from "@tapedb/tapedb/schema";
import { defineContent, field } from "../src/index.ts";

export const content = defineContent({
  author: {
    name: field.string({ required: true, max: 80 }),
    portrait: field.image(),
    // Several people can write a bio at once; their changes merge as they type.
    bio: field.richText({ collaborative: true }),
  },
  post: {
    title: field.string({ required: true, max: 120 }),
    slug: field.slug({ required: true }),
    cover: field.image(),
    summary: field.string({ max: 280, multiline: true, description: "One or two sentences for lists and link previews." }),
    body: field.richText({ required: true }),
    author: field.reference("author", { required: true }),
    related: field.reference("post", { weak: true }),
    section: field.select(["News", "Features", "Opinion"]),
    featured: field.boolean({ label: "Feature on the front page" }),
    publishOn: field.date({ label: "Publish date" }),
    // Stored as a string; the newsroom studio's extension gives it a colour picker.
    accent: field.string({ pattern: /^#[0-9a-f]{6}$/, input: "colour", label: "Accent colour" }),
  },
  // A rich-text field without a lock: last write wins (the tests measure it).
  note: {
    text: field.richText({ lock: false }),
  },
});

export const contentTypes = content.types;

// No models of its own: the CMS brings its models and the rules for public/ files.
export default schema({}, { extensions: [content] });
