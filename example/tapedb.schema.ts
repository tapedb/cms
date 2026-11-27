import { schema } from "@tapedb/tapedb/schema";
import { defineContent, field, publicFiles } from "../src/index.ts";

export const content = defineContent({
  author: {
    name: field.string({ required: true, max: 80 }),
    portrait: field.image(),
    bio: field.richText(),
  },
  post: {
    title: field.string({ required: true, max: 120 }),
    slug: field.slug({ required: true }),
    cover: field.image(),
    summary: field.string({ max: 280 }),
    body: field.richText({ required: true }),
    author: field.reference("author", { required: true }),
    related: field.reference("post", { weak: true }),
  },
  // A rich-text field without a lock: last write wins (the tests measure it).
  note: {
    text: field.richText({ lock: false }),
  },
});

export const contentTypes = content.types;

export default schema(content.models, { files: publicFiles });
