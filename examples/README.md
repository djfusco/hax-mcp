# Examples: what to type

These show how to use this fork with an AI assistant such as Claude. The server
never reads your files or opens web pages. Your assistant reads your materials
(a Project, an upload, a folder) and the server supplies the rules and the
checks. Replace the quoted topics and ids with your own.

Ids you can use come from `profiles://index`: audiences `age-5`, `ages-6-8`,
`grade-9`, `college-intro`, `professional`; faith `christian-general` (the
default); video policies `strict`, `standard`, `off`. Your own copies in
`profiles/` appear there too.

## 1. A homeschool course from your own PDFs

Put your PDFs and notes in a Project (or attach them), then choose the
**Build a course site** prompt from the connector and fill in:

- audience: `ages-6-8`
- topic: `Honeybees and how a hive works`
- faith: `christian-general` (or leave empty)
- video_policy: `strict`

Then add a sentence of your own:

> Use the PDFs and notes in this project. I'm homeschooling a 7-year-old, about
> 6 short lessons.

The assistant shows an outline and waits. Reply with changes or "looks good".
Then it writes the pages, runs the checks, fixes what they report, and gives
you a link that opens the site in Make.

## 2. Using videos you already picked

Don't paste every link into the chat. Put them in a file next to your other
materials ([videos.txt](videos.txt) is a template) and say so:

> Use the videos listed in videos.txt where they fit the lessons.

Each video needs its own full address, plus a few words on where it belongs. A
title with no link can't be used (the server has no search), and a playlist
link can't be opened. The assistant passes your list to the checks, so a video that isn't on it fails. When the server has a YouTube key, each listed video is also screened against the policy and a failing one is reported with its reasons, and the assistant should ask you for another. When the server has no key, listed videos are allowed through unscreened with a warning to preview them. You should still
preview every video yourself.

### Finding videos first, then checking them

The server doesn't search for videos. Your assistant can, if the chat has web
search turned on, and that needs no YouTube key. Ask it for candidates, then
have them checked:

> Find 10 videos for 7-year-olds about how honeybees make honey. Give me the
> addresses and a line on each, and wait. I'll pick which ones to use.

Add the ones you choose to your list (like [videos.txt](videos.txt)) and say
"use these". Then:

- With a YouTube key on the server, each video is checked against the video
  policy (made for kids, age restriction, length, channel).
- With no key, the videos on your list are allowed through unscreened, with a
  warning to preview each one.

A search result being kid-friendly in Google or in the assistant's opinion is
not the same as YouTube marking it made for kids, so a video you like may fail
`strict`. Use `standard` if that happens, or choose another video.

## 3. No videos at all

Choose the video policy `off`, or just give no video links. The text checks
(reading level, words to avoid, scripture translation) still run on every page,
and nothing contacts YouTube.

> Build it from my notes only, no videos.

## 4. Your own church or co-op's view

Copy `profiles/faith/christian-general.yaml` to `profiles/faith/my-church.yaml`,
then add your own lines:

```yaml
bible_translation: "NKJV"
include:
  - "Use the questions from the Westminster Shorter Catechism for the memory work"
avoid:
  - "Teaching on the end times"
```

Restart the server, then choose faith: `my-church`. This shapes the writing and
the checks. The real teaching content still has to come from your materials.

## 5. A draft tradition profile

> Build a course for grade 9 on the history of the early church, faith:
> `catholic`, using the readings in this project.

The `catholic` and `nondenominational-evangelical` profiles are placeholders
marked "DRAFT – needs review by a member of this tradition". The assistant
should tell you so first. Edit the file, or have someone from the tradition
review it, before relying on it.

## 6. A classroom teacher, with links to read

> Build a grade 9 unit on the water cycle, faith `christian-general`, video
> policy `standard`. Base it on the lab handout I attached and on this page:
> https://example.com/water-cycle. Four lessons.

Links work only if your assistant can open web pages (the server doesn't fetch
them). If it can't, paste the text or attach the page as a file.

## 7. Without the prompt picker

You can ask in plain words:

> Using the HAX connector, build a course site for a 5-year-old about farm
> animals from the notes in this project. No videos. Check it before you make it.

This can work, but the prompt is more dependable because it gives the assistant
the chosen profiles and the exact steps.

## 8. Check one video

> Check this video against the strict video policy:
> https://www.youtube.com/watch?v=XXXXXXXXXXX

The answer is pass, fail with each reason, or "not checked" (no
`YOUTUBE_API_KEY`, or YouTube couldn't be reached). It reads YouTube's
information about the video; it can't see the video.

## 9. Check pages you already wrote

> Here are my lesson pages. Check them with `check_site` for audience
> `ages-6-8`, faith `christian-general` and video policy `strict`, and tell me
> what to fix in plain words.

## 10. Fix something

> The grade 9 reading level warning is on lesson 3. Make it easier to read,
> keep the facts the same, and check again.

## What to expect

- The assistant should use only your materials. By default, if you give it
  none, it asks for some.
- Reading level is an estimate. Faith and tone guide the writing; nothing
  verifies doctrine, so have someone from your tradition read the finished
  course.
- Video checks screen metadata only. Always preview videos before using them
  with children.
