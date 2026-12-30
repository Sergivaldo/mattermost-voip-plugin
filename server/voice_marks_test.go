package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const markedPostID = "abcdefghijklmnopqrstuvwxy1"

func newMarksAPI() *stubAPI {
	return &stubAPI{
		kv: map[string][]byte{},
		getPost: func(postID string) (*model.Post, *model.AppError) {
			return &model.Post{Id: postID, ChannelId: "channel-1", Type: voicePostType, Props: model.StringInterface{"voice_duration": 180.4}}, nil
		},
	}
}

func requestMarks(api *stubAPI, method, path, userID, body string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	newTestPlugin(api).ServeHTTP(&plugin.Context{}, rec, newVoiceRequest(method, path, userID, body, true))
	return rec
}

func saveMarks(api *stubAPI, userID, marks string) *httptest.ResponseRecorder {
	return requestMarks(api, http.MethodPut, "/voice-marks", userID, fmt.Sprintf(`{"post_id":%q,"marks":%s}`, markedPostID, marks))
}

func getMarks(t *testing.T, api *stubAPI, userID string) map[string][]voiceMark {
	t.Helper()
	rec := requestMarks(api, http.MethodGet, "/voice-marks?post_ids="+markedPostID, userID, "")
	var marks map[string][]voiceMark
	if err := json.Unmarshal(rec.Body.Bytes(), &marks); rec.Code != http.StatusOK || err != nil {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	return marks
}

func TestVoiceMarksBelongToEachPerson(t *testing.T) {
	api := newMarksAPI()
	if rec := saveMarks(api, "user-1", `[{"seconds":104,"name":" Prazo de entrega "},{"seconds":38,"name":"Valor"}]`); rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	saveMarks(api, "user-2", `[{"seconds":5,"name":"Outra"}]`)

	marks := getMarks(t, api, "user-1")[markedPostID]
	if len(marks) != 2 || marks[0] != (voiceMark{38, "Valor"}) || marks[1] != (voiceMark{104, "Prazo de entrega"}) {
		t.Fatalf("marks = %v", marks)
	}
	if len(api.events) != 2 || api.events[0].UserId != "user-1" {
		t.Fatalf("events must go only to the owner: %v", api.events)
	}

	saveMarks(api, "user-1", `[]`)
	if len(getMarks(t, api, "user-1")) != 0 || len(getMarks(t, api, "user-2")[markedPostID]) != 1 {
		t.Fatal("removing the marks of one person must keep the others")
	}
	saveMarks(api, "user-2", `[]`)
	if len(api.kv) != 0 {
		t.Fatalf("nothing should be stored without marks: %v", api.kv)
	}
}

func TestVoiceMarksValidation(t *testing.T) {
	mark := func(seconds int, name string) string {
		return fmt.Sprintf(`{"seconds":%d,"name":%q}`, seconds, name)
	}
	five := []string{mark(1, "a"), mark(2, "b"), mark(3, "c"), mark(4, "d"), mark(5, "e")}
	cases := []struct {
		name  string
		marks string
		want  int
	}{
		{name: "five marks", marks: "[" + strings.Join(five, ",") + "]", want: http.StatusOK},
		{name: "six marks", marks: "[" + strings.Join(append(five, mark(6, "f")), ",") + "]", want: http.StatusBadRequest},
		{name: "50 characters with accents", marks: "[" + mark(1, strings.Repeat("ã", 50)) + "]", want: http.StatusOK},
		{name: "51 characters", marks: "[" + mark(1, strings.Repeat("a", 51)) + "]", want: http.StatusBadRequest},
		{name: "blank name", marks: "[" + mark(1, "  ") + "]", want: http.StatusBadRequest},
		{name: "negative time", marks: "[" + mark(-1, "a") + "]", want: http.StatusBadRequest},
		{name: "last second", marks: "[" + mark(180, "a") + "]", want: http.StatusOK},
		{name: "after the end", marks: "[" + mark(181, "a") + "]", want: http.StatusBadRequest},
		{name: "same moment twice", marks: "[" + mark(1, "a") + "," + mark(1, "b") + "]", want: http.StatusBadRequest},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if rec := saveMarks(newMarksAPI(), "user-1", tc.marks); rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (body: %s)", rec.Code, tc.want, rec.Body.String())
			}
		})
	}
}

func TestVoiceMarksNeedAccessToTheAudio(t *testing.T) {
	api := newMarksAPI()
	saveMarks(api, "user-1", `[{"seconds":1,"name":"a"}]`)

	api.hasPermissionToChannel = func(_, _ string, permission *model.Permission) bool {
		return permission != model.PermissionReadChannelContent
	}
	if len(getMarks(t, api, "user-1")) != 0 {
		t.Fatal("marks returned without access to the channel")
	}
	if rec := saveMarks(api, "user-1", `[]`); rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusNotFound)
	}

	api = newMarksAPI()
	api.getPost = func(string) (*model.Post, *model.AppError) { return &model.Post{Type: ""}, nil }
	if rec := saveMarks(api, "user-1", `[]`); rec.Code != http.StatusNotFound {
		t.Fatalf("status for a regular post = %d, want %d", rec.Code, http.StatusNotFound)
	}
}

func TestVoiceMarksQueryValidation(t *testing.T) {
	for _, query := range []string{"", "invalid", strings.Repeat(markedPostID+",", 100) + markedPostID} {
		if rec := requestMarks(newMarksAPI(), http.MethodGet, "/voice-marks?post_ids="+query, "user-1", ""); rec.Code != http.StatusBadRequest {
			t.Fatalf("status = %d, want %d", rec.Code, http.StatusBadRequest)
		}
	}
}

func TestVoiceMarksAreDeletedWithTheAudio(t *testing.T) {
	api := newMarksAPI()
	saveMarks(api, "user-1", `[{"seconds":1,"name":"a"}]`)
	p := newTestPlugin(api)

	p.MessageHasBeenDeleted(nil, &model.Post{Id: markedPostID})
	if len(api.kv) != 1 {
		t.Fatal("deleting a regular post must not touch the marks")
	}
	p.MessageHasBeenDeleted(nil, &model.Post{Id: markedPostID, Type: voicePostType})
	if len(api.kv) != 0 {
		t.Fatalf("marks left behind: %v", api.kv)
	}
}

func TestOnActivateRemovesOnlyOldLocks(t *testing.T) {
	api := &stubAPI{kv: map[string][]byte{"voice_marks:post": []byte("{}")}}
	for i := range 1500 {
		api.kv[fmt.Sprintf("voice_file:%d", i)] = []byte("user")
	}
	if err := newTestPlugin(api).OnActivate(); err != nil {
		t.Fatal(err)
	}
	if len(api.kv) != 1 || api.kv["voice_marks:post"] == nil {
		t.Fatalf("%d keys left", len(api.kv))
	}
}
