package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const voiceBody = `{"channel_id":"channel-1","file_ids":["file-1"],"duration":5.5}`

func voiceFile() *model.FileInfo {
	return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "audio/ogg"}
}

func sendVoice(api *stubAPI, body string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	newTestPlugin(api).ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", body, true))
	return rec
}

func TestCreateVoicePostChannelRules(t *testing.T) {
	directChannel := &model.Channel{Id: "channel-1", Type: model.ChannelTypeDirect}
	members := []*model.User{{Id: "user-1"}, {Id: "user-2"}}
	restricted := model.Config{TeamSettings: model.TeamSettings{RestrictDirectMessage: model.NewPointer(model.DirectMessageTeam)}}
	separateTeams := map[string][]*model.Team{"user-1": {{Id: "team-1"}}, "user-2": {{Id: "team-2"}}}

	cases := []struct {
		name    string
		channel *model.Channel
		config  model.Config
		users   []*model.User
		teams   map[string][]*model.Team
		want    int
	}{
		{name: "archived channel", channel: &model.Channel{Id: "channel-1", Type: model.ChannelTypeOpen, DeleteAt: 1}, want: http.StatusBadRequest},
		{name: "unrestricted direct message", channel: directChannel, users: members, teams: separateTeams, want: http.StatusCreated},
		{name: "restricted without common team", channel: directChannel, config: restricted, users: members, teams: separateTeams, want: http.StatusBadRequest},
		{name: "restricted with common team", channel: directChannel, config: restricted, users: members, teams: map[string][]*model.Team{"user-1": {{Id: "team-1"}, {Id: "team-2"}}, "user-2": {{Id: "team-2"}}}, want: http.StatusCreated},
		{name: "restricted with a bot", channel: directChannel, config: restricted, users: []*model.User{{Id: "user-1"}, {Id: "bot", IsBot: true}}, teams: separateTeams, want: http.StatusCreated},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := sendVoice(&stubAPI{
				getChannel:     func(string) (*model.Channel, *model.AppError) { return tc.channel, nil },
				getFileInfo:    func(string) (*model.FileInfo, *model.AppError) { return voiceFile(), nil },
				config:         tc.config,
				usersInChannel: tc.users,
				teamsByUser:    tc.teams,
			}, voiceBody)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (body: %s)", rec.Code, tc.want, rec.Body.String())
			}
		})
	}
}

func TestCreateVoicePostRetry(t *testing.T) {
	existing := model.Post{Id: "post-1", UserId: "user-1", ChannelId: "channel-1", Type: voicePostType}
	cases := []struct {
		name   string
		change func(post *model.Post)
		want   int
	}{
		{name: "returns the post already created", change: func(*model.Post) {}, want: http.StatusOK},
		{name: "rejects a file used by a regular post", change: func(post *model.Post) { post.Type = "" }, want: http.StatusForbidden},
		{name: "rejects a file used in another thread", change: func(post *model.Post) { post.RootId = "root-1" }, want: http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := sendVoice(&stubAPI{
				getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
					file := voiceFile()
					file.PostId = "post-1"
					return file, nil
				},
				getPost: func(string) (*model.Post, *model.AppError) {
					post := existing.Clone()
					tc.change(post)
					return post, nil
				},
				createPost: func(*model.Post) (*model.Post, *model.AppError) {
					t.Fatal("a retry must not create another post")
					return nil, nil
				},
			}, voiceBody)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (body: %s)", rec.Code, tc.want, rec.Body.String())
			}
		})
	}
}

func TestCreateVoicePostFileRules(t *testing.T) {
	cases := []struct {
		name   string
		change func(file *model.FileInfo)
		want   int
	}{
		{name: "deleted", change: func(file *model.FileInfo) { file.DeleteAt = 1 }, want: http.StatusBadRequest},
		{name: "too large", change: func(file *model.FileInfo) { file.Size = maxVoiceFileBytes + 1 }, want: http.StatusRequestEntityTooLarge},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := sendVoice(&stubAPI{getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				file := voiceFile()
				tc.change(file)
				return file, nil
			}}, voiceBody)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (body: %s)", rec.Code, tc.want, rec.Body.String())
			}
		})
	}
}

func TestMessageWillBePosted(t *testing.T) {
	newPlugin := func() *Plugin {
		return newTestPlugin(&stubAPI{getFileInfo: func(string) (*model.FileInfo, *model.AppError) { return voiceFile(), nil }})
	}

	t.Run("ignores other posts and posts synced from other servers", func(t *testing.T) {
		for _, post := range []*model.Post{{Type: ""}, {Type: voicePostType, RemoteId: model.NewPointer("remote-1")}} {
			if replacement, reason := newPlugin().MessageWillBePosted(nil, post); replacement != nil || reason != "" {
				t.Fatalf("post type %q was changed or rejected: %q", post.Type, reason)
			}
		}
	})

	invalid := map[string]*model.Post{
		"no file":          {Type: voicePostType},
		"false duration":   {Type: voicePostType, FileIds: []string{"file-1"}, Props: model.StringInterface{"voice_duration": 1e9}},
		"text as duration": {Type: voicePostType, FileIds: []string{"file-1"}, Props: model.StringInterface{"voice_duration": "long"}},
		"short waveform":   {Type: voicePostType, FileIds: []string{"file-1"}, Props: model.StringInterface{"voice_waveform": []any{1.0, 2.0}}},
	}
	for name, post := range invalid {
		t.Run("rejects "+name, func(t *testing.T) {
			if _, reason := newPlugin().MessageWillBePosted(nil, post); reason == "" {
				t.Fatal("post was accepted")
			}
		})
	}

	t.Run("points the player to the attached file", func(t *testing.T) {
		post, reason := newPlugin().MessageWillBePosted(nil, &model.Post{Type: voicePostType, FileIds: []string{"file-1"}, Props: model.StringInterface{"voice_file_id": "other"}})
		if reason != "" || post.GetProp("voice_file_id") != "file-1" {
			t.Fatalf("reason = %q, post = %v", reason, post)
		}
	})

	t.Run("limits voice posts per user", func(t *testing.T) {
		p := newPlugin()
		send := func(userID string) string {
			_, reason := p.MessageWillBePosted(nil, &model.Post{UserId: userID, Type: voicePostType, FileIds: []string{"file-1"}})
			return reason
		}
		for i := 0; i < maxVoicePostsPerWindow; i++ {
			if reason := send("user-1"); reason != "" {
				t.Fatalf("post %d rejected: %q", i+1, reason)
			}
		}
		if send("user-1") != tooManyVoicePosts || send("user-2") != "" {
			t.Fatal("limit must apply only to the user who reached it")
		}
		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", voiceBody, true))
		if rec.Code != http.StatusTooManyRequests {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusTooManyRequests)
		}
	})
}

func TestVoicePostLimiterStartsNewWindow(t *testing.T) {
	var limiter voicePostLimiter
	now := time.Now()
	for i := 0; i < maxVoicePostsPerWindow; i++ {
		limiter.allow("user-1", now)
	}
	if limiter.allow("user-1", now.Add(voicePostWindow-time.Second)) || !limiter.allow("user-1", now.Add(voicePostWindow)) {
		t.Fatal("limit must be lifted only when the window ends")
	}
}

func TestMessageWillBeUpdated(t *testing.T) {
	oldPost := &model.Post{Type: voicePostType, FileIds: []string{"file-1"}, Props: model.StringInterface{"voice_file_id": "file-1", "voice_duration": 5.0}}
	p := newTestPlugin(&stubAPI{})

	t.Run("keeps the audio and accepts the new text", func(t *testing.T) {
		newPost := &model.Post{Type: voicePostType, Message: "text", FileIds: []string{"file-1"}, Props: model.StringInterface{"voice_file_id": "other", "voice_waveform": []any{}}}
		post, reason := p.MessageWillBeUpdated(nil, newPost, oldPost)
		if reason != "" || post.Message != "text" || post.GetProp("voice_file_id") != "file-1" || post.GetProp("voice_duration") != 5.0 || post.GetProp("voice_waveform") != nil {
			t.Fatalf("reason = %q, post = %v", reason, post)
		}
	})

	t.Run("rejects another attachment", func(t *testing.T) {
		if post, reason := p.MessageWillBeUpdated(nil, &model.Post{Type: voicePostType, FileIds: []string{"file-2"}}, oldPost); post != nil || reason == "" {
			t.Fatal("attachment change was accepted")
		}
	})

	t.Run("does not touch other posts", func(t *testing.T) {
		newPost := &model.Post{Message: "text"}
		if post, reason := p.MessageWillBeUpdated(nil, newPost, &model.Post{}); post != newPost || reason != "" {
			t.Fatal("regular post was changed")
		}
	})
}
