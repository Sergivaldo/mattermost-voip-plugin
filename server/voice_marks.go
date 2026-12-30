package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const (
	voiceMarksKeyPrefix   = "voice_marks:"
	voiceMarksUpdated     = "marks_updated"
	maxVoiceMarks         = 5
	maxVoiceMarkNameRunes = 50
	maxVoiceMarkPosts     = 100
	voiceMarksSaveRetries = 5
)

// voiceMark is a named moment of an audio, seen only by the person who created it.
type voiceMark struct {
	Seconds int    `json:"seconds"`
	Name    string `json:"name"`
}

func (m voiceMark) validate() error {
	if m.Seconds < 0 || m.Seconds > maxVoiceDurationSeconds {
		return errors.New("invalid mark time")
	}
	if m.Name == "" || m.Name != strings.TrimSpace(m.Name) || utf8.RuneCountInString(m.Name) > maxVoiceMarkNameRunes {
		return errors.New("a mark needs a name of up to 50 characters")
	}
	return nil
}

type saveVoiceMarksRequest struct {
	PostID string      `json:"post_id"`
	Marks  []voiceMark `json:"marks"`
}

func (r *saveVoiceMarksRequest) normalize() {
	for i := range r.Marks {
		r.Marks[i].Name = strings.TrimSpace(r.Marks[i].Name)
	}
	slices.SortFunc(r.Marks, func(a, b voiceMark) int { return cmp.Compare(a.Seconds, b.Seconds) })
}

func (r *saveVoiceMarksRequest) validate() error {
	if !model.IsValidId(r.PostID) {
		return errors.New("post_id is required")
	}
	if len(r.Marks) > maxVoiceMarks {
		return errors.New("an audio can have up to 5 marks")
	}
	for i, mark := range r.Marks {
		if err := mark.validate(); err != nil {
			return err
		}
		if i > 0 && r.Marks[i-1].Seconds == mark.Seconds {
			return errors.New("this moment is already marked")
		}
	}
	return nil
}

func (p *Plugin) handleSaveVoiceMarks(w http.ResponseWriter, r *http.Request, userID string) {
	var input saveVoiceMarksRequest
	if err := decodeRequest(w, r, &input); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	input.normalize()
	if err := input.validate(); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	post := p.getReadableVoicePost(userID, input.PostID)
	if post == nil {
		http.Error(w, "audio not found", http.StatusNotFound)
		return
	}
	audio, err := voiceAudioFromPost(post)
	if err == nil && audio.Duration > 0 && len(input.Marks) > 0 && float64(input.Marks[len(input.Marks)-1].Seconds) > audio.Duration {
		http.Error(w, "the mark is after the end of the audio", http.StatusBadRequest)
		return
	}

	if appErr := p.saveVoiceMarks(input.PostID, userID, input.Marks); appErr != nil {
		p.API.LogError("failed to save voice marks", "error", appErr.Error())
		http.Error(w, "could not save the marks", http.StatusInternalServerError)
		return
	}
	// Keeps the other tabs and devices of the same person up to date.
	p.API.PublishWebSocketEvent(voiceMarksUpdated, map[string]any{"post_id": input.PostID}, &model.WebsocketBroadcast{UserId: userID})
	p.writeJSON(w, input.Marks)
}

// handleGetVoiceMarks returns the marks of the person in each of the requested posts that has any.
func (p *Plugin) handleGetVoiceMarks(w http.ResponseWriter, r *http.Request, userID string) {
	postIDs := strings.Split(r.URL.Query().Get("post_ids"), ",")
	if len(postIDs) > maxVoiceMarkPosts {
		http.Error(w, "too many posts", http.StatusBadRequest)
		return
	}

	marksByPost := map[string][]voiceMark{}
	for _, postID := range postIDs {
		if !model.IsValidId(postID) {
			http.Error(w, "invalid post_ids", http.StatusBadRequest)
			return
		}
		_, marksByUser, appErr := p.loadVoiceMarks(postID)
		if appErr != nil {
			http.Error(w, "could not load the marks", http.StatusInternalServerError)
			return
		}
		if marks := marksByUser[userID]; len(marks) > 0 && p.getReadableVoicePost(userID, postID) != nil {
			marksByPost[postID] = marks
		}
	}
	p.writeJSON(w, marksByPost)
}

// MessageHasBeenDeleted removes the marks that everyone made in a deleted audio.
func (p *Plugin) MessageHasBeenDeleted(_ *plugin.Context, post *model.Post) {
	if post.Type != voicePostType {
		return
	}
	if appErr := p.API.KVDelete(voiceMarksKeyPrefix + post.Id); appErr != nil {
		p.API.LogWarn("failed to delete the marks of a voice post", "error", appErr.Error())
	}
}

func (p *Plugin) getReadableVoicePost(userID, postID string) *model.Post {
	post, appErr := p.API.GetPost(postID)
	if appErr != nil || post == nil || post.Type != voicePostType ||
		!p.API.HasPermissionToChannel(userID, post.ChannelId, model.PermissionReadChannelContent) {
		return nil
	}
	return post
}

// loadVoiceMarks also returns the stored value, needed to replace it without losing concurrent changes.
func (p *Plugin) loadVoiceMarks(postID string) ([]byte, map[string][]voiceMark, *model.AppError) {
	stored, appErr := p.API.KVGet(voiceMarksKeyPrefix + postID)
	marksByUser := map[string][]voiceMark{}
	if appErr != nil || stored == nil {
		return nil, marksByUser, appErr
	}
	if err := json.Unmarshal(stored, &marksByUser); err != nil {
		p.API.LogWarn("ignoring unreadable voice marks", "post_id", postID, "error", err.Error())
		return stored, map[string][]voiceMark{}, nil
	}
	return stored, marksByUser, nil
}

// saveVoiceMarks keeps the marks of all people in one value per post, so that they go away together with it.
func (p *Plugin) saveVoiceMarks(postID, userID string, marks []voiceMark) *model.AppError {
	for range voiceMarksSaveRetries {
		stored, marksByUser, appErr := p.loadVoiceMarks(postID)
		if appErr != nil {
			return appErr
		}
		if len(marks) > 0 {
			marksByUser[userID] = marks
		} else {
			delete(marksByUser, userID)
		}

		var saved bool
		if len(marksByUser) == 0 {
			if stored == nil {
				return nil
			}
			saved, appErr = p.API.KVCompareAndDelete(voiceMarksKeyPrefix+postID, stored)
		} else {
			value, err := json.Marshal(marksByUser)
			if err != nil {
				return model.NewAppError("saveVoiceMarks", "voice_marks.marshal", nil, err.Error(), http.StatusInternalServerError)
			}
			saved, appErr = p.API.KVCompareAndSet(voiceMarksKeyPrefix+postID, stored, value)
		}
		if appErr != nil || saved {
			return appErr
		}
	}
	return model.NewAppError("saveVoiceMarks", "voice_marks.conflict", nil, "", http.StatusConflict)
}
