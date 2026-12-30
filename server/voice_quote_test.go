package main

import (
	"net/http"
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
)

func TestVoiceQuoteOnNewReplies(t *testing.T) {
	quotedID, rootID := model.NewId(), model.NewId()
	quotedPost := func() *model.Post {
		return &model.Post{Id: quotedID, RootId: rootID, ChannelId: "channel-1", Type: voicePostType, Props: model.StringInterface{"voice_duration": 42.0}}
	}
	cases := []struct {
		name    string
		seconds any
		change  func(quoted, reply *model.Post)
		want    bool
	}{
		{name: "moment of an audio in the thread", seconds: 12.5, want: true},
		{name: "audio is the thread root", seconds: 0.0, change: func(quoted, reply *model.Post) { quoted.RootId, reply.RootId = "", quotedID }, want: true},
		{name: "audio without stored duration", seconds: 100.0, change: func(quoted, _ *model.Post) { quoted.Props = nil }, want: true},
		{name: "after the end", seconds: 43.0},
		{name: "negative", seconds: -1.0},
		{name: "not a number", seconds: "12"},
		{name: "another thread", seconds: 1.0, change: func(quoted, _ *model.Post) { quoted.RootId = model.NewId() }},
		{name: "another channel", seconds: 1.0, change: func(quoted, _ *model.Post) { quoted.ChannelId = "other" }},
		{name: "not an audio", seconds: 1.0, change: func(quoted, _ *model.Post) { quoted.Type = "" }},
		{name: "outside of a thread", seconds: 1.0, change: func(_, reply *model.Post) { reply.RootId = "" }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			quoted := quotedPost()
			reply := &model.Post{Message: "text", ChannelId: "channel-1", RootId: rootID, Props: model.StringInterface{"voice_quote_post_id": quotedID, "voice_quote_seconds": tc.seconds}}
			if tc.change != nil {
				tc.change(quoted, reply)
			}
			p := newTestPlugin(&stubAPI{getPost: func(string) (*model.Post, *model.AppError) { return quoted, nil }})

			if _, reason := p.MessageWillBePosted(nil, reply); reason != "" {
				t.Fatalf("reply rejected: %q", reason)
			}
			if got := hasVoiceQuote(reply); got != tc.want {
				t.Fatalf("quote kept = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestVoiceQuoteOfDeletedAudioKeepsReply(t *testing.T) {
	reply := &model.Post{Message: "text", RootId: model.NewId(), Props: model.StringInterface{"voice_quote_post_id": model.NewId(), "voice_quote_seconds": 1.0}}
	post, reason := newTestPlugin(&stubAPI{}).MessageWillBePosted(nil, reply)
	if reason != "" || post == nil || post.Message != "text" || hasVoiceQuote(post) {
		t.Fatalf("reason = %q, post = %v", reason, post)
	}
}

func TestVoiceQuoteCannotBeEdited(t *testing.T) {
	p := newTestPlugin(&stubAPI{})
	oldPost := &model.Post{Props: model.StringInterface{"voice_quote_post_id": "quoted", "voice_quote_seconds": 5.0}}

	post, _ := p.MessageWillBeUpdated(nil, &model.Post{Message: "edited"}, oldPost)
	if post.GetProp("voice_quote_post_id") != "quoted" || post.GetProp("voice_quote_seconds") != 5.0 {
		t.Fatalf("quote lost: %v", post.GetProps())
	}
	if post, reason := p.MessageWillBeUpdated(nil, oldPost.Clone(), &model.Post{}); post != nil || reason == "" {
		t.Fatal("quote added by an edit")
	}
}

func TestCreateVoicePostWithQuote(t *testing.T) {
	var saved *model.Post
	rec := sendVoice(&stubAPI{
		getFileInfo: func(string) (*model.FileInfo, *model.AppError) { return voiceFile(), nil },
		createPost: func(post *model.Post) (*model.Post, *model.AppError) {
			saved = post
			return post, nil
		},
	}, `{"channel_id":"channel-1","file_ids":["file-1"],"quote":{"voice_quote_post_id":"quoted","voice_quote_seconds":7.5}}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("status = %d (body: %s)", rec.Code, rec.Body.String())
	}
	if saved.GetProp("voice_quote_post_id") != "quoted" || saved.GetProp("voice_quote_seconds") != 7.5 {
		t.Fatalf("props = %v", saved.GetProps())
	}
}
