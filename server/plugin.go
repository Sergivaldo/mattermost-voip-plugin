package main

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const voicePostType = "custom_voice_message"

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
		Props: props,
	}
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

	r.Body = http.MaxBytesReader(w, r.Body, 8*1024)
	defer r.Body.Close()

	var input createVoicePostRequest
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	if input.ChannelID == "" || len(input.FileIDs) != 1 || input.FileIDs[0] == "" {
		http.Error(w, "channel_id and exactly one file_id are required", http.StatusBadRequest)
		return
	}
	if input.Duration < 0 || input.Duration > 24*60*60 || (len(input.Waveform) != 0 && len(input.Waveform) != 48) {
		http.Error(w, "invalid audio metadata", http.StatusBadRequest)
		return
	}
	for _, value := range input.Waveform {
		if value < 0 || value > 255 {
			http.Error(w, "invalid audio metadata", http.StatusBadRequest)
			return
		}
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
	mimeType := strings.ToLower(strings.TrimSpace(fileInfo.MimeType))
	isAudio := strings.HasPrefix(mimeType, "audio/")
	// Mattermost may identify an audio-only WebM upload as video/webm because
	// WebM is a container format that can hold either audio or video.
	isWebMAudioContainer := mimeType == "video/webm" && strings.EqualFold(fileInfo.Extension, "webm")
	if !isAudio && !isWebMAudioContainer {
		http.Error(w, "uploaded file is not audio", http.StatusBadRequest)
		return
	}

	post, appErr := p.API.CreatePost(newVoicePost(userID, input.ChannelID, input.FileIDs[0], input.Duration, input.Waveform))
	if appErr != nil {
		http.Error(w, "Mattermost rejected the voice post", http.StatusForbidden)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	if err := json.NewEncoder(w).Encode(post); err != nil {
		p.API.LogWarn("failed to encode voice post response", "error", err.Error())
	}
}
