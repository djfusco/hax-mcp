# Course profiles

These files tell the server how to write and check a course. You don't need
to be a programmer to change them: they are plain text.

There are three kinds, one folder each:

| Folder          | Chooses                                          | Example ids                                           |
| --------------- | ------------------------------------------------ | ----------------------------------------------------- |
| `audience/`     | reading level, sentence length, tone, page parts | `age-5`, `ages-6-8`, `grade-9`, `college-intro`       |
| `faith/`        | Bible translation, what to include and avoid     | `christian-general` (the default), `catholic` (DRAFT) |
| `video_policy/` | which YouTube videos are allowed                 | `strict`, `standard`, `off`                           |

## Make your own

1. Copy a file in the same folder, for example `audience/grade-9.yaml` to
   `audience/my-class.yaml`. The file name is the id. Use lowercase letters,
   numbers and dashes.
2. Open it in any text editor and change the values. Lines starting with `#`
   are notes to you; the server ignores them.
3. Keep the spacing (two spaces for indented lines) and the quote marks.
4. Restart the server (or redeploy). A file with a mistake is skipped, and the
   `profiles://problems` resource says which file and which line of values.

## What each setting does

- **Reading level** is a US grade, estimated from sentence and word length. It
  is a guide for English text, not a verdict.
- **Faith profiles guide the writing.** They cannot check that what is written
  is right for your tradition: a person from that tradition should read the
  finished course. `catholic` and `nondenominational-evangelical` are drafts,
  marked "DRAFT – needs review by a member of this tradition".
- **Video policies** are checked against YouTube's own information about each
  video (made for kids, age restriction, length, channel, words in the title).
  That screens the information, not the video: always preview a video yourself.
  Channel ids start with `UC`; find one on the channel's About page, "Share
  channel", "Copy channel ID".
