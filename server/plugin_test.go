package main

import (
	"bytes"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

type stubAPI struct {
	plugin.API
	hasPermissionToChannel func(userID, channelID string, permission *model.Permission) bool
	getPost                func(postID string) (*model.Post, *model.AppError)
	getFileInfo            func(fileID string) (*model.FileInfo, *model.AppError)
	getChannel             func(channelID string) (*model.Channel, *model.AppError)
	config                 model.Config
	usersInChannel         []*model.User
	teamsByUser            map[string][]*model.Team
	kvSetWithOptions       func(key string, value []byte, options model.PluginKVSetOptions) (bool, *model.AppError)
	kvDelete               func(key string) *model.AppError
	createPost             func(post *model.Post) (*model.Post, *model.AppError)
	deletedKeys            []string
	kv                     map[string][]byte
	events                 []*model.WebsocketBroadcast
	warnLogs               int
}

func (s *stubAPI) HasPermissionToChannel(userID, channelID string, permission *model.Permission) bool {
	if s.hasPermissionToChannel != nil {
		return s.hasPermissionToChannel(userID, channelID, permission)
	}
	return true
}

func (s *stubAPI) GetPost(postID string) (*model.Post, *model.AppError) {
	if s.getPost != nil {
		return s.getPost(postID)
	}
	return nil, nil
}

func (s *stubAPI) GetFileInfo(fileID string) (*model.FileInfo, *model.AppError) {
	if s.getFileInfo != nil {
		return s.getFileInfo(fileID)
	}
	return nil, nil
}

func (s *stubAPI) GetChannel(channelID string) (*model.Channel, *model.AppError) {
	if s.getChannel != nil {
		return s.getChannel(channelID)
	}
	return &model.Channel{Id: channelID, Type: model.ChannelTypeOpen}, nil
}

func (s *stubAPI) GetConfig() *model.Config {
	return &s.config
}

func (s *stubAPI) GetUsersInChannel(_, _ string, _, _ int) ([]*model.User, *model.AppError) {
	return s.usersInChannel, nil
}

func (s *stubAPI) GetTeamsForUser(userID string) ([]*model.Team, *model.AppError) {
	return s.teamsByUser[userID], nil
}

func (s *stubAPI) KVSetWithOptions(key string, value []byte, options model.PluginKVSetOptions) (bool, *model.AppError) {
	if s.kvSetWithOptions != nil {
		return s.kvSetWithOptions(key, value, options)
	}
	return true, nil
}

func (s *stubAPI) KVDelete(key string) *model.AppError {
	s.deletedKeys = append(s.deletedKeys, key)
	delete(s.kv, key)
	if s.kvDelete != nil {
		return s.kvDelete(key)
	}
	return nil
}

func (s *stubAPI) CreatePost(post *model.Post) (*model.Post, *model.AppError) {
	if s.createPost != nil {
		return s.createPost(post)
	}
	return post, nil
}

func (s *stubAPI) KVGet(key string) ([]byte, *model.AppError) {
	return s.kv[key], nil
}

func (s *stubAPI) KVList(page, perPage int) ([]string, *model.AppError) {
	keys := slices.Sorted(maps.Keys(s.kv))
	start := min(page*perPage, len(keys))
	return keys[start:min(start+perPage, len(keys))], nil
}

func (s *stubAPI) KVCompareAndSet(key string, oldValue, newValue []byte) (bool, *model.AppError) {
	if !bytes.Equal(s.kv[key], oldValue) {
		return false, nil
	}
	s.kv[key] = newValue
	return true, nil
}

func (s *stubAPI) KVCompareAndDelete(key string, oldValue []byte) (bool, *model.AppError) {
	if !bytes.Equal(s.kv[key], oldValue) {
		return false, nil
	}
	delete(s.kv, key)
	return true, nil
}

func (s *stubAPI) PublishWebSocketEvent(_ string, _ map[string]any, broadcast *model.WebsocketBroadcast) {
	s.events = append(s.events, broadcast)
}

func (s *stubAPI) LogError(_ string, _ ...any) {}

func (s *stubAPI) LogWarn(_ string, _ ...interface{}) {
	s.warnLogs++
}

func TestNewVoicePostIncludesFileIDAttachment(t *testing.T) {
	post := newVoicePost("user-1", createVoicePostRequest{
		ChannelID: "channel-1", RootID: "root-1", FileIDs: []string{"file-1"}, Duration: 12.8, Waveform: []int{0, 99},
	})

	if post.Type != voicePostType {
		t.Fatalf("post type = %q, want %q", post.Type, voicePostType)
	}
	if !reflect.DeepEqual(post.FileIds, model.StringArray{"file-1"}) {
		t.Fatalf("post file IDs = %v, want [file-1]", post.FileIds)
	}
	if got, ok := post.Props["voice_file_id"].(string); !ok || got != "file-1" {
		t.Fatalf("voice_file_id = %v, want %q", post.Props["voice_file_id"], "file-1")
	}
	if post.ChannelId != "channel-1" || post.UserId != "user-1" {
		t.Fatalf("post identity = user %q, channel %q, want user-1/channel-1", post.UserId, post.ChannelId)
	}
	if post.RootId != "root-1" {
		t.Fatalf("post root = %q, want root-1", post.RootId)
	}
}

func newTestPlugin(api *stubAPI) *Plugin {
	p := &Plugin{}
	p.SetAPI(api)
	return p
}

func newVoiceRequest(method, path, userID, body string, withCSRF bool) *http.Request {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if userID != "" {
		req.Header.Set("Mattermost-User-Id", userID)
	}
	if withCSRF {
		req.Header.Set("X-Requested-With", "XMLHttpRequest")
	}
	return req
}

func validWaveform() []int {
	bars := make([]int, 48)
	for i := range bars {
		bars[i] = (i * 5) % 256
	}
	return bars
}

func TestServeHTTPRoutingAndAuth(t *testing.T) {
	p := newTestPlugin(&stubAPI{})

	t.Run("returns 404 on unknown path", func(t *testing.T) {
		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/other", "user-1", "{}", true))
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusNotFound)
		}
	})

	t.Run("returns 405 on non-POST method", func(t *testing.T) {
		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodGet, "/voice-posts", "user-1", "", true))
		if rec.Code != http.StatusMethodNotAllowed {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusMethodNotAllowed)
		}
		if got := rec.Header().Get("Allow"); got != http.MethodPost {
			t.Fatalf("Allow header = %q, want %q", got, http.MethodPost)
		}
	})

	t.Run("returns 401 without user header", func(t *testing.T) {
		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "", "{}", true))
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusUnauthorized)
		}
	})

	t.Run("returns 403 without CSRF or bearer header", func(t *testing.T) {
		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", "{}", false))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusForbidden)
		}
	})
}

func TestServeHTTPValidationErrors(t *testing.T) {
	p := newTestPlugin(&stubAPI{})

	invalidWaveform := make([]int, 48)
	invalidWaveform[0] = 256
	outOfRangeBody, err := json.Marshal(createVoicePostRequest{
		ChannelID: "channel-1",
		FileIDs:   []string{"file-1"},
		Waveform:  invalidWaveform,
	})
	if err != nil {
		t.Fatalf("marshal failed: %v", err)
	}
	tooBigBody := `{"channel_id":"channel-1","file_ids":["` + strings.Repeat("a", maxVoiceBodyBytes) + `"]}`

	cases := []struct {
		name string
		body string
	}{
		{name: "malformed json", body: "{"},
		{name: "unknown field", body: `{"channel_id":"channel-1","file_ids":["file-1"],"extra":true}`},
		{name: "trailing json", body: `{"channel_id":"channel-1","file_ids":["file-1"]}{}`},
		{name: "oversized body", body: tooBigBody},
		{name: "missing channel", body: `{"channel_id":"","file_ids":["file-1"]}`},
		{name: "missing file id", body: `{"channel_id":"channel-1","file_ids":[]}`},
		{name: "multiple file ids", body: `{"channel_id":"channel-1","file_ids":["file-1","file-2"]}`},
		{name: "empty file id", body: `{"channel_id":"channel-1","file_ids":[""]}`},
		{name: "negative duration", body: `{"channel_id":"channel-1","file_ids":["file-1"],"duration":-1}`},
		{name: "excessive duration", body: `{"channel_id":"channel-1","file_ids":["file-1"],"duration":361}`},
		{name: "wrong waveform length", body: `{"channel_id":"channel-1","file_ids":["file-1"],"waveform":[1,2,3]}`},
		{name: "out of range waveform", body: string(outOfRangeBody)},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", tc.body, true))
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("%s: status = %d, want %d (body: %s)", tc.name, rec.Code, http.StatusBadRequest, rec.Body.String())
			}
		})
	}
}

func TestServeHTTPAuthorizationAndFileChecks(t *testing.T) {
	validBody := `{"channel_id":"channel-1","file_ids":["file-1"],"duration":5.5}`

	t.Run("rejects when user lacks channel create post permission", func(t *testing.T) {
		var checkedPerm *model.Permission
		p := newTestPlugin(&stubAPI{
			hasPermissionToChannel: func(userID, channelID string, permission *model.Permission) bool {
				checkedPerm = permission
				return false
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusForbidden)
		}
		if checkedPerm != model.PermissionCreatePost {
			t.Fatalf("checked permission = %v, want PermissionCreatePost", checkedPerm)
		}
	})

	t.Run("rejects when file info is missing", func(t *testing.T) {
		p := newTestPlugin(&stubAPI{
			getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				return nil, model.NewAppError("GetFileInfo", "not_found", nil, "", http.StatusNotFound)
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusBadRequest)
		}
	})

	t.Run("rejects file owned by another user, already posted, or from another channel", func(t *testing.T) {
		badFiles := []*model.FileInfo{
			{Id: "file-1", CreatorId: "other-user", ChannelId: "channel-1", MimeType: "audio/ogg"},
			{Id: "file-1", CreatorId: "user-1", PostId: "existing-post", ChannelId: "channel-1", MimeType: "audio/ogg"},
			{Id: "file-1", CreatorId: "user-1", ChannelId: "other-channel", MimeType: "audio/ogg"},
		}
		for _, fi := range badFiles {
			file := fi
			p := newTestPlugin(&stubAPI{
				getFileInfo: func(string) (*model.FileInfo, *model.AppError) { return file, nil },
			})

			rec := httptest.NewRecorder()
			p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
			if rec.Code != http.StatusForbidden {
				t.Fatalf("status = %d, want %d", rec.Code, http.StatusForbidden)
			}
		}
	})

	t.Run("rejects non-audio files including video/webm with non-webm extension", func(t *testing.T) {
		nonAudioFiles := []*model.FileInfo{
			{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "image/png", Extension: "png"},
			{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "video/webm", Extension: "mp4"},
		}
		for _, fi := range nonAudioFiles {
			file := fi
			p := newTestPlugin(&stubAPI{
				getFileInfo: func(string) (*model.FileInfo, *model.AppError) { return file, nil },
			})

			rec := httptest.NewRecorder()
			p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d", rec.Code, http.StatusBadRequest)
			}
		}
	})

	t.Run("rejects file already locked by a prior voice post", func(t *testing.T) {
		p := newTestPlugin(&stubAPI{
			getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "audio/ogg"}, nil
			},
			kvSetWithOptions: func(key string, value []byte, options model.PluginKVSetOptions) (bool, *model.AppError) {
				if key != "voice_file:file-1" || string(value) != "user-1" || !options.Atomic || options.OldValue != nil || options.ExpireInSeconds == 0 {
					t.Fatalf("unexpected KVSetWithOptions args: key=%q value=%q options=%+v", key, string(value), options)
				}
				return false, nil
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
		if rec.Code != http.StatusConflict {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusConflict)
		}
	})

	t.Run("returns 500 when KV store fails", func(t *testing.T) {
		p := newTestPlugin(&stubAPI{
			getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "audio/ogg"}, nil
			},
			kvSetWithOptions: func(string, []byte, model.PluginKVSetOptions) (bool, *model.AppError) {
				return false, model.NewAppError("KVSetWithOptions", "db_err", nil, "", http.StatusInternalServerError)
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusInternalServerError)
		}
	})

	t.Run("releases KV lock when CreatePost fails", func(t *testing.T) {
		api := &stubAPI{
			getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "audio/ogg"}, nil
			},
			createPost: func(*model.Post) (*model.Post, *model.AppError) {
				return nil, model.NewAppError("CreatePost", "err", nil, "", http.StatusForbidden)
			},
		}
		p := newTestPlugin(api)

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", validBody, true))
		if rec.Code != http.StatusForbidden {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusForbidden)
		}
		if !reflect.DeepEqual(api.deletedKeys, []string{"voice_file:file-1"}) {
			t.Fatalf("deletedKeys = %v, want [voice_file:file-1]", api.deletedKeys)
		}
	})
}

func TestServeHTTPSuccess(t *testing.T) {
	waveform := validWaveform()
	payload, err := json.Marshal(createVoicePostRequest{
		ChannelID: "channel-1",
		FileIDs:   []string{"file-1"},
		Duration:  12.4,
		Waveform:  waveform,
	})
	if err != nil {
		t.Fatalf("marshal failed: %v", err)
	}

	t.Run("creates post for audio/* upload with X-Requested-With", func(t *testing.T) {
		var savedPost *model.Post
		p := newTestPlugin(&stubAPI{
			getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "audio/ogg; codecs=opus", Extension: "ogg"}, nil
			},
			createPost: func(post *model.Post) (*model.Post, *model.AppError) {
				savedPost = post
				created := post.Clone()
				created.Id = "post-1"
				return created, nil
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", string(payload), true))

		if rec.Code != http.StatusCreated {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusCreated)
		}
		if got := rec.Header().Get("Content-Type"); got != "application/json" {
			t.Fatalf("Content-Type = %q, want application/json", got)
		}
		if savedPost == nil || savedPost.Type != voicePostType || !reflect.DeepEqual(savedPost.FileIds, model.StringArray{"file-1"}) || savedPost.Props["voice_file_id"] != "file-1" || savedPost.Props["voice_duration"] != 12.4 {
			t.Fatalf("unexpected saved post: %+v", savedPost)
		}
		var created model.Post
		if err := json.NewDecoder(bytes.NewReader(rec.Body.Bytes())).Decode(&created); err != nil {
			t.Fatalf("decode response failed: %v", err)
		}
		if created.Id != "post-1" || created.Type != voicePostType {
			t.Fatalf("created post: id = %q, type = %q", created.Id, created.Type)
		}
	})

	t.Run("creates post for video/webm audio container with bearer auth", func(t *testing.T) {
		p := newTestPlugin(&stubAPI{
			getFileInfo: func(string) (*model.FileInfo, *model.AppError) {
				return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "video/webm", Extension: "webm"}, nil
			},
			createPost: func(post *model.Post) (*model.Post, *model.AppError) {
				created := post.Clone()
				created.Id = "post-2"
				return created, nil
			},
		})

		req := newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", `{"channel_id":"channel-1","file_ids":["file-1"]}`, false)
		req.Header.Set("Authorization", "Bearer user-token")
		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, req)

		if rec.Code != http.StatusCreated {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusCreated)
		}
	})
}

func TestServeHTTPThreadRoot(t *testing.T) {
	audioFile := func(string) (*model.FileInfo, *model.AppError) {
		return &model.FileInfo{Id: "file-1", CreatorId: "user-1", ChannelId: "channel-1", MimeType: "audio/ogg"}, nil
	}

	invalidRoots := []struct {
		name   string
		root   *model.Post
		appErr *model.AppError
	}{
		{name: "missing or deleted", appErr: model.NewAppError("GetPost", "not_found", nil, "", http.StatusNotFound)},
		{name: "from another channel", root: &model.Post{Id: "root-1", ChannelId: "other-channel"}},
		{name: "itself a reply", root: &model.Post{Id: "root-1", ChannelId: "channel-1", RootId: "other-root"}},
	}
	for _, tc := range invalidRoots {
		t.Run("rejects root "+tc.name, func(t *testing.T) {
			p := newTestPlugin(&stubAPI{
				getPost:     func(string) (*model.Post, *model.AppError) { return tc.root, tc.appErr },
				getFileInfo: audioFile,
				kvSetWithOptions: func(string, []byte, model.PluginKVSetOptions) (bool, *model.AppError) {
					t.Fatal("file must not be locked for an invalid root")
					return false, nil
				},
				createPost: func(*model.Post) (*model.Post, *model.AppError) {
					t.Fatal("post must not be created for an invalid root")
					return nil, nil
				},
			})

			rec := httptest.NewRecorder()
			p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", `{"channel_id":"channel-1","root_id":"root-1","file_ids":["file-1"]}`, true))
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d (body: %s)", rec.Code, http.StatusBadRequest, rec.Body.String())
			}
		})
	}

	t.Run("creates a reply when root is valid", func(t *testing.T) {
		var savedPost *model.Post
		p := newTestPlugin(&stubAPI{
			getPost: func(postID string) (*model.Post, *model.AppError) {
				return &model.Post{Id: postID, ChannelId: "channel-1"}, nil
			},
			getFileInfo: audioFile,
			createPost: func(post *model.Post) (*model.Post, *model.AppError) {
				savedPost = post
				return post, nil
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", `{"channel_id":"channel-1","root_id":"root-1","file_ids":["file-1"]}`, true))
		if rec.Code != http.StatusCreated {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusCreated)
		}
		if savedPost == nil || savedPost.RootId != "root-1" {
			t.Fatalf("unexpected saved post: %+v", savedPost)
		}
	})

	t.Run("creates a channel post without looking up a root", func(t *testing.T) {
		var savedPost *model.Post
		p := newTestPlugin(&stubAPI{
			getPost: func(string) (*model.Post, *model.AppError) {
				t.Fatal("root must not be looked up for a channel post")
				return nil, nil
			},
			getFileInfo: audioFile,
			createPost: func(post *model.Post) (*model.Post, *model.AppError) {
				savedPost = post
				return post, nil
			},
		})

		rec := httptest.NewRecorder()
		p.ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(http.MethodPost, "/voice-posts", "user-1", `{"channel_id":"channel-1","file_ids":["file-1"]}`, true))
		if rec.Code != http.StatusCreated {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusCreated)
		}
		if savedPost == nil || savedPost.RootId != "" {
			t.Fatalf("unexpected saved post: %+v", savedPost)
		}
	})
}
