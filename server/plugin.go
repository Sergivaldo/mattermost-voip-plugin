package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/mattermost/mattermost/server/public/model"
	"github.com/mattermost/mattermost/server/public/plugin"
)

const maxVoiceBodyBytes = 8 * 1024

type Plugin struct {
	plugin.MattermostPlugin
	limiter voicePostLimiter
}

// OnActivate removes the locks left without expiration by versions before 1.2.0.
// The plugin stores nothing else in the KV store.
func (p *Plugin) OnActivate() error {
	if appErr := p.API.KVDeleteAll(); appErr != nil {
		p.API.LogWarn("failed to remove old voice file locks", "error", appErr.Error())
	}
	return nil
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
	p.handleCreateVoicePost(w, r, userID)
}

func (p *Plugin) handleCreateVoicePost(w http.ResponseWriter, r *http.Request, userID string) {
	input, err := decodeCreateVoicePostRequest(w, r)
	if err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	post, created, reqErr := p.createVoicePost(userID, input)
	if reqErr != nil {
		http.Error(w, reqErr.message, reqErr.status)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	if created {
		w.WriteHeader(http.StatusCreated)
	}
	if err := json.NewEncoder(w).Encode(post); err != nil {
		p.API.LogWarn("failed to encode voice post response", "error", err.Error())
	}
}

// MessageWillBePosted applies the voice rules to every new post, since the Mattermost API
// also accepts voice posts and quotes without going through this plugin's endpoint.
func (p *Plugin) MessageWillBePosted(_ *plugin.Context, post *model.Post) (*model.Post, string) {
	// Posts synced from another server were already checked there and receive their files later.
	if post.GetRemoteID() != "" {
		return nil, ""
	}
	isVoicePost := post.Type == voicePostType
	if isVoicePost {
		if err := p.prepareVoicePost(post); err != nil {
			return nil, err.Error()
		}
	}
	// The quoted audio may have been deleted meanwhile, which is no reason to lose the reply.
	dropQuote := hasVoiceQuote(post) && !p.isValidVoiceQuote(post)
	if dropQuote {
		// Mattermost merges the returned props into the original ones, so they are blanked and not removed.
		voiceQuote{}.addTo(post)
	}
	if !isVoicePost && !dropQuote {
		return nil, ""
	}
	return post, ""
}

func (p *Plugin) prepareVoicePost(post *model.Post) error {
	if len(post.FileIds) != 1 {
		return errors.New("a voice post needs exactly one audio file")
	}
	audio, err := voiceAudioFromPost(post)
	if err != nil {
		return err
	}
	audio.FileID = post.FileIds[0]
	if err := audio.validate(); err != nil {
		return err
	}
	if _, reqErr := p.getVoiceFile(audio.FileID); reqErr != nil {
		return errors.New(reqErr.message)
	}
	if !p.limiter.allow(post.UserId, time.Now()) {
		return errors.New(tooManyVoicePosts)
	}
	post.AddProp(voiceFileIDProp, audio.FileID)
	return nil
}

// MessageWillBeUpdated keeps the audio of a voice post and the quote of a reply unchanged on edits.
func (p *Plugin) MessageWillBeUpdated(_ *plugin.Context, newPost, oldPost *model.Post) (*model.Post, string) {
	kept := voiceQuoteProps
	if oldPost.Type == voicePostType {
		if !slices.Equal(newPost.FileIds, oldPost.FileIds) {
			return nil, "the audio of a voice post cannot be changed"
		}
		kept = slices.Concat(voiceQuoteProps, voiceProps)
	}
	for _, name := range kept {
		if value := oldPost.GetProp(name); value != nil {
			newPost.AddProp(name, value)
		} else if newPost.GetProp(name) != nil {
			return nil, "voice data cannot be added to an existing post"
		}
	}
	return newPost, ""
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
