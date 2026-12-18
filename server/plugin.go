package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const (
	voicePostType     = "custom_voice_message"
	voiceFileLockKey  = "voice_file:"
	maxVoiceBodyBytes = 8 * 1024
)

type Plugin struct {
	plugin.MattermostPlugin
}

type createVoicePostRequest struct {
	ChannelID string   `json:"channel_id"`
	FileIDs   []string `json:"file_ids"`
	Duration  float64  `json:"duration"`
	Waveform  []int    `json:"waveform"`
}

func newVoicePost(userID, channelID, fileID string, duration float64, waveform []int) *model.Post {
	props := map[string]interface{}{"voice_file_id": fileID}
	if duration > 0 {
		props["voice_duration"] = duration
	}
	if len(waveform) == 48 {
		props["voice_waveform"] = waveform
	}
	return &model.Post{
		UserId: userID, ChannelId: channelID, Message: "", Type: voicePostType,
		FileIds: []string{fileID}, Props: props,
	}
}

func hasValidRequestOriginHeader(r *http.Request) bool {
	if strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Requested-With")), "XMLHttpRequest") {
		return true
	}
	auth := strings.ToLower(strings.TrimSpace(r.Header.Get("Authorization")))
	return strings.HasPrefix(auth, "bearer ")
}

func decodeCreateVoicePostRequest(w http.ResponseWriter, r *http.Request) (createVoicePostRequest, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxVoiceBodyBytes)
	defer r.Body.Close()

	var input createVoicePostRequest
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		return input, err
	}
	var trailing interface{}
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return input, errors.New("unexpected trailing request body")
	}
	return input, nil
}

func isSupportedVoiceFile(fileInfo *model.FileInfo) bool {
	mimeType := strings.ToLower(strings.TrimSpace(fileInfo.MimeType))
	if strings.HasPrefix(mimeType, "audio/") {
		return true
	}
	// Mattermost may identify an audio-only WebM upload as video/webm because
	// WebM is a container format that can hold either audio or video.
	return mimeType == "video/webm" && strings.EqualFold(fileInfo.Extension, "webm")
}

func hasValidAudioMetadata(input createVoicePostRequest) bool {
	if input.Duration < 0 || input.Duration > 24*60*60 {
		return false
	}
	if len(input.Waveform) != 0 && len(input.Waveform) != 48 {
		return false
	}
	for _, value := range input.Waveform {
		if value < 0 || value > 255 {
			return false
		}
	}
	return true
}

func (p *Plugin) ServeHTTP(_ *plugin.Context, w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/voice-posts" {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	userID := r.Header.Get("Mattermost-User-Id")
	if userID == "" {
		http.Error(w, "authentication required", http.StatusUnauthorized)
		return
	}
	if !hasValidRequestOriginHeader(r) {
		http.Error(w, "CSRF check failed", http.StatusForbidden)
		return
	}

	input, err := decodeCreateVoicePostRequest(w, r)
	if err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	if input.ChannelID == "" || len(input.FileIDs) != 1 || input.FileIDs[0] == "" {
		http.Error(w, "channel_id and exactly one file_id are required", http.StatusBadRequest)
		return
	}
	if !hasValidAudioMetadata(input) {
		http.Error(w, "invalid audio metadata", http.StatusBadRequest)
		return
	}
	if !p.API.HasPermissionToChannel(userID, input.ChannelID, model.PermissionCreatePost) {
		http.Error(w, "user does not have permission to post in this channel", http.StatusForbidden)
		return
	}

	fileInfo, appErr := p.API.GetFileInfo(input.FileIDs[0])
	if appErr != nil || fileInfo == nil {
		http.Error(w, "audio file not found", http.StatusBadRequest)
		return
	}
	if fileInfo.CreatorId != userID || fileInfo.PostId != "" || fileInfo.ChannelId != input.ChannelID {
		http.Error(w, "file cannot be used for this voice post", http.StatusForbidden)
		return
	}
	if !isSupportedVoiceFile(fileInfo) {
		http.Error(w, "uploaded file is not audio", http.StatusBadRequest)
		return
	}

	lockKey := voiceFileLockKey + input.FileIDs[0]
	locked, appErr := p.API.KVCompareAndSet(lockKey, nil, []byte(userID))
	if appErr != nil {
		http.Error(w, "could not verify audio file state", http.StatusInternalServerError)
		return
	}
	if !locked {
		http.Error(w, "file cannot be used for this voice post", http.StatusForbidden)
		return
	}

	post, appErr := p.API.CreatePost(newVoicePost(userID, input.ChannelID, input.FileIDs[0], input.Duration, input.Waveform))
	if appErr != nil {
		if delErr := p.API.KVDelete(lockKey); delErr != nil {
			p.API.LogWarn("failed to release voice file lock after post creation error", "error", delErr.Error())
		}
		http.Error(w, "Mattermost rejected the voice post", http.StatusForbidden)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	if err := json.NewEncoder(w).Encode(post); err != nil {
		p.API.LogWarn("failed to encode voice post response", "error", err.Error())
	}
}
